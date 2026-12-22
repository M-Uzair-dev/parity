import { expect, test } from 'vitest';
import { readPreview } from './preview';

const read = (text: string) => readPreview(new File([text], 'bill.csv'));

test('columns keep the order of the file and show its first three rows', async () => {
  expect(await read('Service,Order Number,Total\nPICK,A-1,2.95\n\nSTORAGE,,520.00\nFUEL,,11.27\nLABELS,,125.25\n')).toEqual([
    { name: 'Service', usable: true, cells: ['PICK', 'STORAGE', 'FUEL'] },
    { name: 'Order Number', usable: true, cells: ['A-1', '', ''] },
    { name: 'Total', usable: true, cells: ['2.95', '520.00', '11.27'] },
  ]);
});
test('quoted commas, line breaks and quotes stay inside their cell', async () => {
  expect((await read('\uFEFFItem;Total\r\n"Pick; ""express""\nnext day";"1,50"\r\n')).map(c => [c.name, c.cells])).toEqual([['Item', ['Pick; "express"\nnext day']], ['Total', ['1,50']]]);
});
test('columns without a name, or an earlier copy of a repeated one, are shown but cannot be chosen', async () => {
  expect((await read('Qty,,Qty\n1,x,2\n')).map(c => [c.name, c.usable])).toEqual([['Qty', false], ['', false], ['Qty', true]]);
});
