const { Parser } = require('@dbml/core');

try {
  const db = Parser.parse('Table pool {\n  id newww [primary key]\n}', 'dbml');
  const field = db.schemas[0].tables[0].fields[0];
  console.log(field.name, field.type.type_name, field.token);
} catch (e) {
  console.error(e);
}
