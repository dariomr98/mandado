// Invented tickets: products, amounts, dates and times are made up; only the layout is real. Never commit a real ticket: this repository is public.
export const SORIANA_1 = `                         TIENDA (000)
       Tiendas Soriana, S.A. de C.V.
             05/03/2025 10:00:00 001 02 03 04
                         AUTOCOBRO
                                 PRECIO    PRECIO
 CANT SKU ARTICULO               NORMAL    PROMOCION TOTAL
2.000 901 AGUACATE PRUEBA KG       20.00             40.00
3.000 902 JITOMATE PRUEBA KG       10.00    8.00     24.00
    1 903 MIEL PRUEBA              61.00             61.00
                      IMPUESTO: 1.00
                   TOTAL                            125.00
                   TARJETA CREDITO                  125.00
                        Articulos 3`;

export const SORIANA_2 = `                         TIENDA (000)
       Tiendas Soriana, S.A. de C.V.
             20/03/2025 12:00:00 001 02 03 05
                         AUTOCOBRO
                                 PRECIO    PRECIO
 CANT SKU ARTICULO               NORMAL    PROMOCION TOTAL
1.250 901 AGUACATE PRUEBA KG       44.00   36.00     45.00
    5 904 ATUN PRUEBA LATA         11.00             55.00
0.800 902 JITOMATE PRUEBA KG       70.00   55.00     44.00
1.300 903 PAPAS PRUEBA 2.50 K      22.00             28.60
    1 905 LATA GRANDE 1.50         31.00             31.00
    1 906 ARTICULO CARO         1,250.00          1,250.00
           DONATIVO PRUEBA                            0.40
                      IMPUESTO: 1.00
                   TOTAL                          1,454.00
                   TARJETA CREDITO                1,454.00
                        Articulos 10
        Cuenta No.: *0000     Total M.N.:$1,454.00`;

export const CARNEMART = `                carneMart
                CMT PRUEBA
           CAJERO: PERSONA DE PRUEBA
                              P.UNIT   P.TOTAL
Res
PG    1.200 MOLIDA PRUEBA       130.00    156.00
Aves
PG    2.456 PECHUGA PRUEBA S     75.00    184.20
Quesos
PG    0.750 QUESO PRUEBA        140.00    105.00
SUBTOTAL DE VENTA ------->               $445.20
IVA ------------------------->              0.00
TOTAL ----------------------->           $445.20
O/CREDITO ENTRE $  445.20 SU CAMBIO $       0.00
Folio Nota:#A0000001          ID Tienda:M000
#0000001 22/03/25 11:05 POS #01 TDA #000`;

const bytes = s => Buffer.from(s, 'latin1');
function pdf(stream, resources, box, extra = []) {
  const objs = [bytes('<</Type/Catalog/Pages 2 0 R>>'), bytes('<</Type/Pages/Kids[3 0 R]/Count 1>>'),
    bytes(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${box}]/Contents 4 0 R/Resources<<${resources}>>>>`),
    bytes(`<</Length ${stream.length}>>stream\n${stream}\nendstream`), ...extra];
  let out = bytes('%PDF-1.4\n');
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out = Buffer.concat([out, bytes(`${i + 1} 0 obj\n`), o, bytes('\nendobj\n')]); });
  return Buffer.concat([out, bytes(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${out.length}\n%%EOF`)]);
}
// A PDF with text, like the ones Soriana sends.
export function textPdf(text) {
  const rows = text.split('\n'), h = rows.length * 6 + 40, esc = s => s.replace(/[\\()]/g, '\\$&');
  return pdf(rows.map((r, i) => `BT /F1 4 Tf 10 ${h - 20 - i * 6} Td (${esc(r)}) Tj ET`).join('\n'), '/Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Courier>>>>', `175 ${h}`);
}
// A scanned PDF: a picture and no text.
export const scanPdf = (jpeg, w, h) => pdf(`q ${w / 4} 0 0 ${h / 4} 0 0 cm /I Do Q`, '/XObject<</I 5 0 R>>', `${w / 4} ${h / 4}`,
  [Buffer.concat([bytes(`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n`), jpeg, bytes('\nendstream')])]);
