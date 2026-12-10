'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  classAmountCents,
  getClassesForMonthChild,
  getMonthSummary,
  getChildMonthSummary,
  removePaymentForMonthChild,
  formatDateES,
  monthLabelES,
  shiftMonth,
  getMonthsWithClasses,
  parseHoursInput,
  parseRateInput,
  resolveClassDate,
  sanitizeState,
  parseBackup,
} = require('../app.js');

function makeFixture() {
  return {
    version: 1,
    children: [
      { id: 'c1', name: 'Ana', hourlyRate: 20, createdAt: '2026-11-01T10:00:00.000Z' },
      { id: 'c2', name: 'Luis', hourlyRate: 25, createdAt: '2026-11-01T10:01:00.000Z' },
      { id: 'c3', name: 'Marta', hourlyRate: 18, createdAt: '2026-11-01T10:02:00.000Z' },
      { id: 'c4', name: 'Sin clases', hourlyRate: 22, createdAt: '2026-11-01T10:03:00.000Z' },
    ],
    classes: [
      { id: 'l1', childId: 'c1', date: '2026-12-01', hours: 1, rate: 20, createdAt: '2026-12-01T10:00:00.000Z' },
      { id: 'l2', childId: 'c1', date: '2026-12-03', hours: 1.5, rate: 20, createdAt: '2026-12-03T10:00:00.000Z' },
      { id: 'l3', childId: 'c1', date: '2026-12-10', hours: 0.5, rate: 20, createdAt: '2026-12-10T10:00:00.000Z' },
      { id: 'l4', childId: 'c1', date: '2026-12-15', hours: 1, rate: 30, createdAt: '2026-12-15T10:00:00.000Z' },
      { id: 'l5', childId: 'c2', date: '2026-12-02', hours: 2, rate: 25, createdAt: '2026-12-02T10:00:00.000Z' },
      { id: 'l6', childId: 'c2', date: '2026-12-08', hours: 0.5, rate: 25, createdAt: '2026-12-08T10:00:00.000Z' },
      { id: 'l7', childId: 'c3', date: '2026-12-31', hours: 1.25, rate: 18, createdAt: '2026-12-31T10:00:00.000Z' },
      { id: 'l8', childId: 'c2', date: '2026-11-20', hours: 2, rate: 18, createdAt: '2026-11-20T10:00:00.000Z' },
      { id: 'l9', childId: 'c1', date: '2027-01-05', hours: 1, rate: 30, createdAt: '2027-01-05T10:00:00.000Z' },
    ],
    payments: [
      { childId: 'c1', month: '2026-12', paidAt: '2026-12-20T10:00:00.000Z' },
      { childId: 'c3', month: '2026-11', paidAt: '2026-11-30T10:00:00.000Z' },
    ],
  };
}

test('el resumen mensual calcula horas e importes por alumno y totales', () => {
  const summary = getMonthSummary(makeFixture(), '2026-12');

  const byChild = Object.fromEntries(
    summary.children.map((entry) => [
      entry.childId,
      { hours: entry.hours, amountCents: entry.amountCents, lessonCount: entry.lessonCount },
    ]),
  );

  assert.deepEqual(byChild.c1, { hours: 4, amountCents: 9000, lessonCount: 4 });
  assert.deepEqual(byChild.c2, { hours: 2.5, amountCents: 6250, lessonCount: 2 });
  assert.deepEqual(byChild.c3, { hours: 1.25, amountCents: 2250, lessonCount: 1 });
  assert.deepEqual(byChild.c4, { hours: 0, amountCents: 0, lessonCount: 0 });

  assert.equal(summary.totalCents, 17500);
  assert.equal(summary.totalHours, 7.75);
  assert.equal(summary.classCount, 7);
  assert.equal(summary.studentCount, 3);
  assert.equal(summary.activeChildren.length, 3);
});

test('las clases conservan el precio guardado aunque cambie la tarifa actual', () => {
  const data = makeFixture();
  data.children.find((child) => child.id === 'c1').hourlyRate = 99;

  const summary = getMonthSummary(data, '2026-12');
  const ana = getChildMonthSummary(summary, 'c1');

  assert.equal(ana.amountCents, 9000, 'las clases antiguas mantienen 20 €/h y una nueva 30 €/h');
  assert.equal(ana.hours, 4);
});

test('los pagos afectan solo a su mes y calculan pendiente y cobrado', () => {
  const data = makeFixture();
  const december = getMonthSummary(data, '2026-12');

  assert.equal(december.paidCents, 9000, 'Ana está pagada en diciembre');
  assert.equal(december.pendingCents, 8500);
  assert.equal(december.paidCount, 1);
  assert.equal(december.pendingCount, 2);
  assert.equal(getChildMonthSummary(december, 'c1').paid, true);
  assert.equal(getChildMonthSummary(december, 'c2').paid, false);

  const november = getMonthSummary(data, '2026-11');
  assert.equal(november.totalCents, 3600, 'dos horas de Luis a 18 €/h');
  assert.equal(november.totalHours, 2);
  assert.equal(november.pendingCents, 3600);
  assert.equal(november.paidCount, 0);
});

test('al cambiar las clases se puede invalidar solo el pago del mes y alumno afectados', () => {
  const payments = [
    { childId: 'c1', month: '2026-12', paidAt: '2026-12-20T10:00:00.000Z' },
    { childId: 'c1', month: '2026-11', paidAt: '2026-11-20T10:00:00.000Z' },
    { childId: 'c2', month: '2026-12', paidAt: '2026-12-20T10:00:00.000Z' },
  ];

  const withoutAnaDecember = removePaymentForMonthChild(payments, '2026-12', 'c1');
  assert.deepEqual(
    withoutAnaDecember.map((payment) => `${payment.month}|${payment.childId}`),
    ['2026-11|c1', '2026-12|c2'],
  );
  assert.equal(payments.length, 3, 'la función no debe modificar el array original');

  const unchanged = removePaymentForMonthChild(payments, '2026-10', 'c1');
  assert.deepEqual(unchanged, payments);
});

test('un mes sin clases devuelve totales a cero y ninguna fila activa', () => {
  const summary = getMonthSummary(makeFixture(), '2026-10');

  assert.equal(summary.totalCents, 0);
  assert.equal(summary.totalHours, 0);
  assert.equal(summary.pendingCents, 0);
  assert.equal(summary.paidCents, 0);
  assert.equal(summary.studentCount, 0);
  assert.equal(summary.activeChildren.length, 0);
});

test('las clases de un alumno y mes se filtran y ordenan de más reciente a más antigua', () => {
  const lessons = getClassesForMonthChild(makeFixture(), '2026-12', 'c1');

  assert.deepEqual(
    lessons.map((lesson) => lesson.id),
    ['l4', 'l3', 'l2', 'l1'],
  );
  assert.deepEqual(
    getClassesForMonthChild(makeFixture(), '2026-12', 'c4'),
    [],
  );
});

test('el importe de una clase se redondea a céntimos', () => {
  assert.equal(classAmountCents({ hours: 1.5, rate: 20 }), 3000);
  assert.equal(classAmountCents({ hours: 0.5, rate: 25 }), 1250);
  assert.equal(classAmountCents({ hours: 0.33, rate: 19.99 }), 660);
  assert.equal(classAmountCents({ hours: 1.25, rate: 18 }), 2250);
});

test('los meses cambian correctamente al cruzar de año', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2026-03', -1), '2026-02');
  assert.equal(monthLabelES('2026-12'), 'Diciembre de 2026');
});

test('los meses con clases se agrupan y ordenan de más reciente a más antiguo', () => {
  assert.deepEqual(getMonthsWithClasses(makeFixture().classes), [
    { month: '2027-01', count: 1 },
    { month: '2026-12', count: 7 },
    { month: '2026-11', count: 1 },
  ]);
  assert.deepEqual(getMonthsWithClasses([]), []);
  assert.deepEqual(
    getMonthsWithClasses([{ date: 'fecha-invalida' }, { date: '2026-12-01' }]),
    [{ month: '2026-12', count: 1 }],
  );
});

test('las fechas se muestran en formato DD/MM/AAAA', () => {
  assert.equal(formatDateES('2026-12-03'), '03/12/2026');
  assert.equal(formatDateES('2027-01-05'), '05/01/2027');
  assert.equal(formatDateES('03/12/2026'), '');
});

test('al editar sin tocar la fecha se conserva la de esa clase, no la de otra', () => {
  assert.equal(
    resolveClassDate('2026-12-20', '2026-12-05', false),
    '2026-12-05',
    'un valor visual antiguo no debe cambiar la fecha de la clase',
  );
  assert.equal(resolveClassDate('2026-12-20', '2026-12-05', true), '2026-12-20');
  assert.equal(resolveClassDate('2026-12-20', '', false), '2026-12-20');
  assert.equal(resolveClassDate('', '2026-12-05', false), '2026-12-05');
});

test('se aceptan horas y precios con coma o punto y se rechazan valores inválidos', () => {
  assert.equal(parseHoursInput('1,5'), 1.5);
  assert.equal(parseHoursInput('0.5'), 0.5);
  assert.equal(parseHoursInput('2'), 2);
  assert.equal(parseRateInput('20,50'), 20.5);
  assert.equal(parseRateInput(' 25 '), 25);

  assert.equal(parseHoursInput('0'), null);
  assert.equal(parseHoursInput('-1'), null);
  assert.equal(parseHoursInput('25'), null);
  assert.equal(parseHoursInput('texto'), null);
  assert.equal(parseRateInput('0'), null);
  assert.equal(parseRateInput('abc'), null);
});

test('la importación valida la estructura y rechaza clases huérfanas', () => {
  const valid = makeFixture();
  const normalized = sanitizeState(valid);

  assert.equal(normalized.children.length, 4);
  assert.equal(normalized.classes.length, 9);
  assert.equal(parseBackup({ app: 'mis-clases-particulares', ...valid }).classes.length, 9);

  const orphanClass = makeFixture();
  orphanClass.classes.push({
    id: 'bad',
    childId: 'no-existe',
    date: '2026-12-20',
    hours: 1,
    rate: 20,
  });
  assert.throws(() => parseBackup(orphanClass), /no válidas/);

  assert.throws(() => parseBackup({ hola: 'mundo' }), /no contiene/);
});
