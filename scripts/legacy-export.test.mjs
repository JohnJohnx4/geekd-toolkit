import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLegacyExport } from './legacy-export.mjs';

const schema = 'CREATE TABLE IF NOT EXISTS "BuyTransaction" ("id" TEXT, "notes" TEXT, "cash_paid" NUMERIC, "paid" BOOLEAN);';

test('parses quoted notes, multiline values, and decimal amounts without evaluating the export',()=>{
  const source = "-- Comment\n"+schema+"\nINSERT INTO \"BuyTransaction\" (\"id\",\"notes\",\"cash_paid\",\"paid\") VALUES "+
    "('test-id','O''Neil;\nDROP TABLE example;',12.50,true),('second',NULL,0,false);";
  assert.deepEqual(parseLegacyExport(source).BuyTransaction,[
    {id:'test-id',notes:"O'Neil;\nDROP TABLE example;",cash_paid:'12.50',paid:true},
    {id:'second',notes:null,cash_paid:'0',paid:false},
  ]);
});

test('rejects executable statements and unsupported expressions',()=>{
  assert.throws(()=>parseLegacyExport(schema+' DROP TABLE example;'),/Unexpected legacy export syntax/);
  assert.throws(()=>parseLegacyExport(schema+' INSERT INTO "BuyTransaction" ("id") VALUES (current_user);'),/Unexpected legacy export syntax/);
  assert.throws(()=>parseLegacyExport(schema+' INSERT INTO "BuyTransaction" ("id","id") VALUES (\'a\',\'b\');'),/Unexpected legacy export syntax/);
});
