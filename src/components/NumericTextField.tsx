import { forwardRef, useState } from "react";
import { TextField, type TextFieldProps } from "@mui/material";

// Keep numeric state intact while presenting an untouched zero as a placeholder.
const NumericTextField = forwardRef<HTMLDivElement, TextFieldProps>(function NumericTextField(props, ref) {
  const [editing, setEditing] = useState(false);
  const [touched, setTouched] = useState(false);
  const suppliedInput = typeof props.slotProps?.htmlInput === "object" ? props.slotProps.htmlInput : undefined;
  const inputMode = suppliedInput?.inputMode ?? props.inputProps?.inputMode;
  if (props.type !== "number" && inputMode !== "numeric" && inputMode !== "decimal") return <TextField {...props} ref={ref} />;
  const { value, defaultValue, onFocus, onBlur, onChange, slotProps, inputProps, sx } = props;
  const isZero = value !== undefined && value !== null && value !== "" && Number(value) === 0;
  const showBlank = isZero && (!editing || !touched);
  return <TextField {...props} ref={ref}
    value={showBlank ? "" : value}
    defaultValue={defaultValue !== undefined && Number(defaultValue) === 0 ? "" : defaultValue}
    placeholder={props.placeholder ?? "0"}
    onFocus={(event) => { setEditing(true); setTouched(false); onFocus?.(event); }}
    onBlur={(event) => { setEditing(false); setTouched(false); onBlur?.(event); }}
    onChange={(event) => { setTouched(true); onChange?.(event); }}
    slotProps={{ ...slotProps, htmlInput: (ownerState) => {
      const supplied = typeof slotProps?.htmlInput === "function" ? slotProps.htmlInput(ownerState) : slotProps?.htmlInput;
      const attrs = { ...inputProps, ...supplied };
      const step = "step" in attrs ? attrs.step : undefined;
      return { inputMode: step === "any" || (step !== undefined && Number(step) % 1 !== 0) ? "decimal" : "numeric", ...attrs };
    } }}
    sx={[{ "& input:focus::placeholder": { opacity: 0 } }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]} />;
});

export default NumericTextField;
