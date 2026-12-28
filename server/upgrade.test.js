const test=require('node:test');
const assert=require('node:assert/strict');
const {upgrade}=require('./upgrade');
const source=require('node:fs').readFileSync(__dirname+'/init-schema.js','utf8');
const splitSql=require('node:vm').runInNewContext('('+source.slice(source.indexOf('function splitSql'),source.indexOf('async function ensureSchema'))+')');
const original="enum('available','reserved','sold','returned','in_transit')";
function fixture(Type) {
  const statements=[];
  return {statements,query:async sql=>{
    statements.push(sql);
    if(sql.startsWith('SELECT GET_LOCK')) return [[{acquired:1}]];
    if(sql.startsWith('SHOW COLUMNS')) return [[{Type,Null:'NO',Default:'available'}]];
    return [[]];
  }};
}
test('upgrade existing status once, allow reruns and stop on unknown enum',async()=>{
  for(const type of [original,original.slice(0,-1)+",'dealer_stock')"]) {
    const db=fixture(type);
    await upgrade(db,splitSql);
    assert.equal(db.statements.filter(s=>s.startsWith('ALTER')).length,Number(type===original));
    assert.equal(db.statements.filter(s=>s.startsWith('CREATE TABLE')).length,5);
    assert.equal(db.statements.some(s=>/^(DROP|DELETE|TRUNCATE)/i.test(s)),false);
  }
  await assert.rejects(upgrade(fixture('varchar(40)'),splitSql),/Unexpected/);
});
