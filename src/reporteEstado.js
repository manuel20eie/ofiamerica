// "Reporte de Estado": Excel con el mismo formato de CLIENTES FOCUS.xlsx
// (hoja Clientes con tabla y hoja Resumen con conteos). Usa ExcelJS para poder dar formato.
// Recibe filas ya calculadas por la app, para poder probarlo también fuera del navegador.

const AZUL = 'FF1F3864';
const ROJO = 'FFF8CBAD', AMARILLO = 'FFFFE699', VERDE = 'FFC6EFCE', GRIS = 'FFE7E6E6';
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb }, bgColor: { argb } });
const toDate = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const ddmmyyyy = s => s ? s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) : '';
const diff = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

export const COLS = [
  ['N°', 5], ['Razón social', 36], ['RUT empresa', 14], ['Representante legal', 34], ['RUT representante', 15],
  ['Teléfono', 17], ['Correo', 34], ['Contrato inicial', 13], ['Inicio contrato', 13], ['Duración', 11],
  ['Vencimiento', 13], ['Días para vencer', 10], ['Estado contrato', 13], ['Tipo de cliente', 20],
  ['Estado trámite', 14], ['Observaciones / próxima acción', 40]
];

/**
 * rows: [{razon,rut,rep,repRut,tel,email,desde,inicio,meses,duracion,vence,susp,tipoTramite,estado,obs}]
 *   inicio = inicio del período vigente (ISO), meses = 12/6/3, vence = vencimiento (ISO, para el valor guardado)
 *   estado = 'Pendiente' | 'Completado' | 'Dado de baja'
 * hoy: 'AAAA-MM-DD'. anticipo: días para "Por vencer" (30 en el original).
 */
export async function buildReporteEstado(ExcelJS, rows, hoy, anticipo = 30) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'OfiAmérica · Gestión de clientes';
  wb.created = new Date();
  const ws = wb.addWorksheet('Clientes', { views: [{ state: 'frozen', xSplit: 2, ySplit: 4, topLeftCell: 'C5', activeCell: 'C5' }] });
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  ws.getCell('A1').value = 'REPORTE DE ESTADO – CARTERA DE CLIENTES';
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL } };
  ws.getCell('A2').value = 'Actualizado al ' + ddmmyyyy(hoy);
  ws.getCell('A2').font = { size: 9 };
  COLS.forEach(([, w], i) => { ws.getColumn(i + 1).width = w; });

  const first = 5, last = Math.max(first, first + rows.length - 1);
  const tableRows = rows.map((r, i) => {
    const n = first + i;
    const venceVal = r.vence ? diff(hoy, r.vence) : null;
    const estK = r.susp ? 'Suspendido' : !r.vence ? 'Sin contrato' : venceVal < 0 ? 'Vencido' : venceVal <= anticipo ? 'Por vencer' : 'Vigente';
    return [
      i + 1, r.razon || '', r.rut || '', r.rep || '', r.repRut || '', r.tel || '', r.email || '',
      toDate(r.desde), toDate(r.inicio), r.duracion || '',
      r.inicio ? { formula: `EDATE(I${n},${r.meses || 12})`, result: toDate(r.vence) } : null,
      r.inicio ? { formula: `K${n}-TODAY()`, result: venceVal } : null,
      r.susp ? 'Suspendido' : { formula: `IF(K${n}="","Sin contrato",IF(L${n}<0,"Vencido",IF(L${n}<=${anticipo},"Por vencer","Vigente")))`, result: estK },
      r.tipoTramite || '', r.estado || '', r.obs || ''
    ];
  });
  ws.addTable({
    name: 'Clientes', ref: 'A4', headerRow: true, totalsRow: false,
    style: { theme: 'TableStyleLight1', showRowStripes: false },
    columns: COLS.map(([name]) => ({ name, filterButton: true })),
    rows: tableRows.length ? tableRows : [COLS.map(() => '')]
  });
  ws.getRow(4).eachCell(c => {
    c.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    c.fill = fill(AZUL);
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  ws.getRow(4).height = 30;
  for (let n = first; n <= last; n++) {
    const row = ws.getRow(n);
    for (let col = 1; col <= COLS.length; col++) {
      const c = row.getCell(col);
      c.font = Object.assign({ size: 10 }, col === 12 ? {} : {});
      c.alignment = { vertical: 'top', wrapText: col === 16 || col === 2 || col === 4 };
      if ([8, 9, 11].includes(col)) { c.numFmt = 'dd-mm-yyyy'; c.alignment = { vertical: 'top', horizontal: 'center' }; }
      if (col === 12) { c.numFmt = '0;[Red]-0'; c.alignment = { vertical: 'top', horizontal: 'center' }; }
      if ([1, 10, 13, 15].includes(col)) c.alignment = { vertical: 'top', horizontal: 'center' };
    }
  }
  const rule = (col, text, argb, p) => ({ type: 'expression', priority: p, formulae: [`$${col}${first}="${text}"`], style: { fill: fill(argb) } });
  ws.addConditionalFormatting({ ref: `M${first}:M${last}`, rules: [rule('M', 'Vencido', ROJO, 1), rule('M', 'Por vencer', AMARILLO, 2), rule('M', 'Vigente', VERDE, 3), rule('M', 'Suspendido', GRIS, 4)] });
  ws.addConditionalFormatting({ ref: `O${first}:O${last}`, rules: [rule('O', 'Pendiente', AMARILLO, 5), rule('O', 'Completado', VERDE, 6), rule('O', 'Aprobada', VERDE, 7), rule('O', 'Dado de baja', GRIS, 8)] });

  // Hoja Resumen: conteos con fórmulas sobre la hoja Clientes (se recalculan si se edita).
  const rs = wb.addWorksheet('Resumen');
  rs.getColumn(1).width = 28; rs.getColumn(2).width = 12;
  rs.getCell('A1').value = 'REPORTE DE ESTADO – RESUMEN'; rs.getCell('A1').font = { bold: true, size: 14 };
  rs.getCell('A2').value = 'Al ' + ddmmyyyy(hoy);
  ['Indicador', 'Cantidad'].forEach((t, i) => { const c = rs.getRow(4).getCell(i + 1); c.value = t; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill(AZUL); c.alignment = { horizontal: 'center' }; });
  const R = col => `Clientes!${col}${first}:${col}${last}`;
  const cnt = (f) => rows.filter(f).length;
  const kst = r => { if (r.susp) return 'Suspendido'; if (!r.vence) return ''; const d = diff(hoy, r.vence); return d < 0 ? 'Vencido' : d <= anticipo ? 'Por vencer' : 'Vigente'; };
  const items = [
    ['Total clientes (sin dados de baja)', `COUNTA(${R('B')})-COUNTIF(${R('O')},"Dado de baja")`, cnt(r => r.estado !== 'Dado de baja')],
    ['Contratos anuales', `COUNTIF(${R('J')},"Anual")`, cnt(r => r.duracion === 'Anual')],
    ['Contratos semestrales', `COUNTIF(${R('J')},"Semestral")`, cnt(r => r.duracion === 'Semestral')],
    ['Contratos trimestrales', `COUNTIF(${R('J')},"Trimestral")`, cnt(r => r.duracion === 'Trimestral')],
    null,
    ['Contratos vigentes', `COUNTIF(${R('M')},"Vigente")`, cnt(r => kst(r) === 'Vigente')],
    [`Por vencer (≤ ${anticipo} días)`, `COUNTIF(${R('M')},"Por vencer")`, cnt(r => kst(r) === 'Por vencer')],
    ['Vencidos', `COUNTIF(${R('M')},"Vencido")`, cnt(r => kst(r) === 'Vencido')],
    null,
    ['Clientes con empresa', `COUNTIF(${R('N')},"Cliente con empresa")`, cnt(r => r.tipoTramite === 'Cliente con empresa')],
    ['Clientes sin empresa', `COUNTIF(${R('N')},"Cliente sin empresa")`, cnt(r => r.tipoTramite === 'Cliente sin empresa')],
    ['Cambios de dirección', `COUNTIF(${R('N')},"Cambio de dirección")`, cnt(r => r.tipoTramite === 'Cambio de dirección')],
    ['Dados de baja', `COUNTIF(${R('O')},"Dado de baja")`, cnt(r => r.estado === 'Dado de baja')],
    ['Trámites pendientes', `COUNTIF(${R('O')},"Pendiente")`, cnt(r => r.estado === 'Pendiente')],
    ['Clientes sin teléfono', `COUNTBLANK(${R('F')})`, cnt(r => !r.tel)]
  ];
  let n = 5;
  items.forEach(it => {
    if (it) {
      rs.getCell('A' + n).value = it[0];
      const b = rs.getCell('B' + n); b.value = { formula: it[1], result: it[2] }; b.font = { bold: true }; b.alignment = { horizontal: 'center' };
    }
    n++;
  });
  n++;
  rs.getCell('A' + n).value = 'Para ver solo los pendientes: en la hoja Clientes, filtra la columna «Estado trámite» por Pendiente.';
  rs.getCell('A' + n).font = { italic: true, size: 9 };
  return wb.xlsx.writeBuffer();
}
