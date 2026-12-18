type CsvValue = string | number | boolean | null | undefined;

function serializeCell(value: CsvValue) {
  let text = value === null || value === undefined ? '' : String(value);

  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  if (/[;"\r\n]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvValue[])[],
) {
  const records = [headers, ...rows];

  return `\uFEFF${records
    .map((row) => row.map(serializeCell).join(';'))
    .join('\r\n')}\r\n`;
}
