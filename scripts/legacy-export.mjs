import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const allowedTables = new Set(['BuyTransaction','CardShowBuy','Consignment','EmployeeTrade',
  'SafeCashLog','SafeCount','ActivityLog','StaffMember']);

export function parseLegacyExport(source) {
  let pos = 0;
  const schema = new Map();
  const rows = Object.fromEntries([...allowedTables].map(name => [name, []]));
  const read = (expression) => {
    expression.lastIndex = pos;
    const result = expression.exec(source);
    if (result) pos = expression.lastIndex;
    return result;
  };
  const skip = () => read(/(?:\s+|--[^\r\n]*)*/y);
  const fail = () => { throw new Error('Unexpected legacy export syntax at offset ' + pos + '. No SQL was executed.'); };
  const take = (expression) => { skip(); return read(expression) ?? fail(); };
  const name = () => take(/"([A-Za-z_][A-Za-z_0-9]*)"/y)[1];
  const comma = () => { skip(); return Boolean(read(/,/y)); };
  const list = (item) => {
    take(/\(/y);
    const items = [item()];
    while (comma()) items.push(item());
    take(/\)/y);
    return items;
  };
  const value = () => {
    skip();
    if (read(/'/y)) {
      let result = '';
      for (;;) {
        const end = source.indexOf("'", pos);
        if (end < 0) return fail();
        result += source.slice(pos, end);
        pos = end + 1;
        if (!read(/'/y)) return result;
        result += "'";
      }
    }
    const literal = read(/(?:NULL|TRUE|FALSE)\b/iy)?.[0].toUpperCase();
    if (literal) return literal === 'NULL' ? null : literal === 'TRUE';
    return read(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/iy)?.[0] ?? fail();
  };
  skip();
  while (pos < source.length) {
    if (read(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/iy)) {
      const table = name();
      if (!allowedTables.has(table) || schema.has(table)) fail();
      schema.set(table,list(() => {
        const column = name();
        take(/(?:TEXT(?:\[\])?|NUMERIC|BOOLEAN)\b(?:\[\])?/iy);
        return column;
      }));
    } else if (read(/INSERT\s+INTO\b/iy)) {
      const table = name();
      const columns = list(name);
      const defined = schema.get(table);
      if (!defined || new Set(columns).size !== columns.length || columns.some(column => !defined.includes(column))) fail();
      take(/VALUES\b/iy);
      do {
        const values = list(value);
        if (values.length !== columns.length) fail();
        rows[table].push(Object.fromEntries(columns.map((column,i) => [column,values[i]])));
      } while (comma());
    } else fail();
    take(/;/y);
    skip();
  }
  if (!schema.size) fail();
  return rows;
}

const nonEmpty = (value) => typeof value === 'string' && !['','{}','[]'].includes(value.trim());
const present = (records,key) => records.filter(record => nonEmpty(record[key])).length;
const numeric = (value) => Number(value) || 0;
const distribution = (records,key, labels) => {
  const counts = {};
  for (const row of records) {
    const raw = (row[key] ?? '').toString().trim().toLowerCase();
    const label = labels.includes(raw) ? raw : raw ? '(other)' : '(empty)';
    counts[label] = (counts[label] ?? 0) + 1;
  }
  return counts;
};

function summarize(rows) {
  const buys = rows.BuyTransaction;
  const safe = rows.SafeCashLog;
  const buyIds = new Set(buys.map(row=>row.id));
  return {
    tables: Object.fromEntries(Object.entries(rows).map(([table,records]) => {
      const dates = records.map(row=>row.date || row.created_date)
        .map(date => /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date ?? '') ? date.slice(0,10) : null).filter(Boolean).sort();
      return [table,{rows:records.length,sample:records.filter(row=>row.is_sample===true).length,
        dateRange: dates.length ? [dates[0],dates.at(-1)] : null,
        missingId:records.length-present(records,'id'),duplicateId:records.length-new Set(records.map(row=>row.id)).size}];
    })),
    buys: {
      withPhone:present(buys,'customer_phone'), withIdNumber:present(buys,'customer_id_number'),
      withPhotos:present(buys,'photos'), withCheckNumber:present(buys,'check_number'),
      statuses:distribution(buys,'contact_status',['not_contacted','contacted_awaiting_pickup','no_answer','picked_up','completed','pending','cancelled','canceled','in_progress','accepted','declined']),
      outcomes:distribution(buys,'step3_outcome',['accepted','declined','picked_up','completed','no_answer','returned','cancelled','canceled']),
      inProgress:buys.filter(row=>row.is_in_progress).length,
      cashReady:buys.filter(row=>row.cash_ready).length,
      dated:buys.filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date??'')).length,
      clockFormats: {
        timeOfDay:buys.filter(row=>/^\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]m)?$/i.test(row.time_submitted??'')).length,
        timestamp:buys.filter(row=>/^\d{4}-\d{2}-\d{2}T/.test(row.time_submitted??'')).length,
      },
    },
    safe: {
      linkedToBuy:safe.filter(row=>buyIds.has(row.buy_transaction_id)).length,
      missingLinkedBuy:safe.filter(row=>nonEmpty(row.buy_transaction_id)&&!buyIds.has(row.buy_transaction_id)).length,
      linkedToDeposit:present(safe,'bank_deposit_id'),
      bothDirections:safe.filter(row=>numeric(row.cash_in)>0 && numeric(row.cash_out)>0).length,
      coinMovements:safe.filter(row=>/^coins$/i.test(row.type??'')).length,
      types:distribution(safe,'type',['buy','cash for safe','cash_for_safe','deposit','bank deposit','bank_deposit','coins','coin rolls','other']),
      pools:distribution(safe,'pool',['buy','buy_cash','buy cash','register','register_deposits','register deposits','show','show_cash','coins']),
    },
  };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const path = process.argv[2];
    if (!path || process.argv.length !== 3) throw new Error('Usage: node scripts/legacy-export.mjs PATH_TO_EXPORT');
    process.stdout.write(JSON.stringify(summarize(parseLegacyExport(readFileSync(path,'utf8'))),null,2)+'\n');
  } catch(error) {
    process.stderr.write((error.message ?? 'Audit failed.')+'\n');
    process.exitCode = 1;
  }
}
