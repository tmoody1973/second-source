// The one answer to "does a statement start on this line": `name =` (not `==`). What follows is lang-core's to judge, so data
// statements (`items = [a, b]`, `title = "x"`, `n = 42`, `$state = ...`) are statements too. Group 1 is the statement's name.
export const STATEMENT_START = /^\s*([A-Za-z_$][\w$]*)\s*=(?!=)/;
