export const EMPLOYEE_AUTH_CHANGED = "geekd:employee-auth-changed";

export const notifyEmployeeAuthChanged = () => {
  window.dispatchEvent(new Event(EMPLOYEE_AUTH_CHANGED));
};
