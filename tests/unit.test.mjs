import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTicket } from '../js/parsers/index.js';
import { budgetFor, nextPeriod, periodFor, prevPeriod, summary } from '../js/periods.js';
import { matchLine, productId, suggestName } from '../js/match.js';
import { estimate, listTotals, priceIndex, productStats } from '../js/prices.js';
import { idFrom, parseNum, validDate } from '../js/util.js';
import { draftFromTicket, draftProblem } from '../js/actions.js';
import { CARNEMART, SORIANA_2 } from './tickets.mjs';

test('Soriana: cantidades, promociones, cargos y total', () => {
  const t = parseTicket(SORIANA_2);
  assert.equal(t.store_id, 'soriana'); assert.equal(t.date, '2025-03-20');
  assert.equal(t.total, 1454); assert.equal(t.sum, 1454); assert.deepEqual(t.unread, []);
  const pick = n => { const { sku, quantity, unit, regular_price, promo_price, total } = t.lines.find(l => l.name.startsWith(n)); return [sku, quantity, unit, regular_price, promo_price, total]; };
  assert.deepEqual(pick('AGUACATE'), ['901', 1.25, 'kg', 44, 36, 45]);
  assert.deepEqual(pick('ATUN'), ['904', 5, 'pza', 11, null, 55]);
  assert.deepEqual(pick('ARTICULO CARO'), ['906', 1, 'pza', 1250, null, 1250]);
  assert.equal(t.lines.find(l => l.sku === '903').name, 'PAPAS PRUEBA 2.50 K');
  assert.deepEqual(pick('LATA GRANDE 1.50'), ['905', 1, 'pza', 31, null, 31]); // a size is not a price
  assert.equal(t.lines.at(-1).kind, 'charge');
  assert.ok(t.lines.every(l => !l.doubt));
});

test('Soriana: una línea ilegible se reporta, no se pierde en silencio', () => {
  const t = parseTicket(SORIANA_2.replace('    5 904 ATUN PRUEBA LATA         11.00             55.00', '    5 904 ATUN PRUEBA'));
  assert.deepEqual(t.unread, ['5 904 ATUN PRUEBA']);
  assert.notEqual(t.sum, t.total);
});

test('Carne Mart: categorías, kilos y total', () => {
  const t = parseTicket(CARNEMART);
  assert.equal(t.store_id, 'carnemart'); assert.equal(t.date, '2025-03-22'); assert.equal(t.total, 445.2); assert.equal(t.sum, 445.2);
  assert.deepEqual(t.lines.map(l => [l.category, l.quantity, l.name, l.regular_price, l.total]), [
    ['Res', 1.2, 'MOLIDA PRUEBA', 130, 156], ['Aves', 2.456, 'PECHUGA PRUEBA S', 75, 184.2], ['Quesos', 0.75, 'QUESO PRUEBA', 140, 105]]);
  assert.ok(t.fingerprint);
});

test('Carne Mart con errores de OCR: corrige un dígito y marca lo demás', () => {
  const t = parseTicket(CARNEMART.replace('2.456 PECHUGA PRUEBA S ', '2,056 PECHUGA PRUEBA $ ').replace('105.00', '105,00').replace('1.200 MOLIDA', '0.111 MOLIDA'));
  assert.equal(t.lines[1].quantity, 2.456); assert.ok(t.lines[1].fixed);
  assert.equal(t.lines[2].total, 105);
  assert.ok(t.lines[0].doubt); assert.equal(t.lines[0].quantity, 0.111);
});

test('Sin fecha legible no se puede guardar hasta escribirla', () => {
  const d = draftFromTicket(parseTicket(CARNEMART.replace('22/03/25', '2?/03/25')), 'foto');
  assert.equal(d.date, ''); assert.equal(draftProblem(d), 'Falta la fecha.');
  assert.equal(draftProblem({ ...d, date: '2025-03-22' }), null);
});

test('Otros textos no se confunden con un ticket', () => assert.equal(parseTicket('Factura de luz 100.00'), null));

test('Quincenas: día de pago, fin de mes corto y cambio de año', () => {
  assert.deepEqual(periodFor('2025-12-15'), { start: '2025-12-15', end: '2025-12-30' });
  assert.deepEqual(periodFor('2025-12-20'), { start: '2025-12-15', end: '2025-12-30' });
  assert.deepEqual(periodFor('2026-12-31'), { start: '2026-12-31', end: '2027-01-14' });
  assert.deepEqual(periodFor('2027-02-28'), { start: '2027-02-28', end: '2027-03-14' });
  assert.deepEqual(periodFor('2028-02-28'), { start: '2028-02-15', end: '2028-02-28' });
  const cal = { first_day: 1, second_day: 16 };
  assert.deepEqual(periodFor('2026-12-31', cal), { start: '2026-12-16', end: '2026-12-31' });
  // every day of three years belongs to exactly one period, whatever the start days
  for (const days of [undefined, cal, { first_day: 10, second_day: 30 }]) {
    let p = periodFor('2026-01-20', days);
    for (let i = 0; i < 72; i++) { const n = nextPeriod(p, days); assert.deepEqual(prevPeriod(n, days), p); assert.deepEqual(periodFor(p.end, days), p); p = n; }
  }
});

test('Presupuesto: se hereda, no aplica hacia atrás y cuenta las dos tiendas', () => {
  const budgets = [{ start_date: '2025-02-28', amount: 2500 }, { start_date: '2025-03-15', amount: 3000 }];
  assert.equal(budgetFor(budgets, periodFor('2025-02-20')), null);
  assert.equal(budgetFor(budgets, periodFor('2025-03-01')).amount, 2500);
  assert.equal(budgetFor(budgets, periodFor('2025-06-20')).amount, 3000);
  const s = summary({ budgets, period: periodFor('2025-03-20'), purchases: [{ date: '2025-03-15', total: 1700.1 }, { date: '2025-03-22', total: 400.2 }, { date: '2025-03-14', total: 999 }] });
  assert.equal(s.spent, 2100.3); assert.equal(s.available, 899.7); assert.equal(Math.round(s.pct), 70);
});

test('Asociación: conocido, sugerido, nuevo y ambiguo', () => {
  const ing = (id, name) => ({ id, name });
  const line = (name, sku = '1') => ({ kind: 'product', name, sku });
  const m = (l, products, ings) => matchLine(l, 'soriana', products, ings);
  assert.equal(m(line('AGUACATE PRUEBA KG'), [], []).newName, 'Aguacate');
  assert.equal(m(line('AGUACATE PRUEBA KG'), [], []).status, 'new');
  assert.equal(m(line('AGUACATE PRUEBA KG'), [], [ing('a', 'aguacate')]).status, 'suggested');
  const known = [{ id: productId('soriana', '1', 'AGUACATE PRUEBA KG'), store_id: 'soriana', sku: '1', name: 'AGUACATE PRUEBA KG', ingredient_id: 'a' }];
  assert.deepEqual([m(line('AGUACATE PRUEBA KG'), known, [ing('a', 'Aguacate')]).status, m(line('AGUACATE PRUEBA KG'), known, [ing('a', 'Aguacate')]).ingredientId], ['known', 'a']);
  assert.equal(m(line('CEBOLLA MORADA PRUEBA'), [], [ing('c', 'Cebolla')]).status, 'ambiguous');
  assert.equal(suggestName('CREMA DENTAL PRUEBA'), 'Pasta dental');
  assert.equal(suggestName('PAPAS CHIPS PRUEBA'), 'Papas fritas');
  // the 3-digit SKU repeats between products
  assert.notEqual(productId('soriana', '903', 'MIEL PRUEBA'), productId('soriana', '903', 'PAPAS PRUEBA 2.50 K'));
});

test('Carne Mart: un nombre mal leído propone el producto de siempre, con confirmación', () => {
  const p = { id: productId('carnemart', null, 'MOLIDA ESPECIAL PRUEBA'), store_id: 'carnemart', sku: null, name: 'MOLIDA ESPECIAL PRUEBA', ingredient_id: 'r' };
  const r = matchLine({ kind: 'product', name: 'MOLIDA ESPECTAL PRUEBA', sku: null }, 'carnemart', [p], [{ id: 'r', name: 'Carne molida' }]);
  assert.deepEqual([r.status, r.productId, r.ingredientId], ['suggested', p.id, 'r']);
});

test('Precios: típico, alza fuerte con precio normal y sin mezclar unidades', () => {
  const rec = (date, regular_price, extra) => ({ date, regular_price, promo_price: null, unit: 'kg', position: 0, quantity: 1, product_id: 'p', ...extra });
  const s = productStats([rec('2025-03-15', 70, { promo_price: 55 }), rec('2025-01-10', 30), rec('2025-02-10', 32)]);
  assert.equal(s.typical, 32); assert.equal(s.usualBefore, 31); assert.ok(s.strongRise);
  assert.equal(productStats([rec('2025-01-10', 30)]).change, null);
  assert.equal(productStats([rec('2025-01-10', 5, { unit: 'pza' }), rec('2025-02-10', 32)]).change, null);
  assert.equal(productStats([rec('2025-01-10', 48), rec('2025-02-10', 48, { promo_price: 20 })]).change, 0);
  const idx = priceIndex({ ingredients: [{ id: 'i', name: 'Jitomate' }], products: [{ id: 'p', store_id: 'soriana', ingredient_id: 'i' }], records: [rec('2025-01-10', 30), rec('2025-03-15', 70)] });
  assert.equal(estimate(idx.rows[0], { unit: 'kg' }).price, 70);
  assert.equal(estimate(idx.rows[0], { storeId: 'carnemart' }), null);
});

test('Lista: lo ya comprado no se cuenta dos veces', () => {
  const t = listTotals([{ price: null, quantity: 1.5 }, { price: 10, quantity: 2, checked: true }, { price: 99, quantity: 1, purchase_id: 'x' }, { price: null, quantity: 1, none: true }], it => it.none ? null : 40);
  assert.deepEqual(t, { pending: 80, unpriced: 1, bought: 1, cart: 20 });
});

test('Números y fechas escritos a mano', () => {
  assert.deepEqual(['1,234.50', '1,5', '12', '', 'x', '$20', '1,234'].map(parseNum), [1234.5, 1.5, 12, null, null, 20, 1234]);
  assert.ok(validDate('2026-02-28')); assert.ok(!validDate('2026-02-30'));
  assert.match(idFrom('x'), /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});
