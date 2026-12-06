import { describe, expect, it } from 'vitest';
import { parseList } from './gphoto-list.ts';

// Real output captured from an X-T30 III (gphoto2 2.5.32), trimmed.
const sample = `There is no file in folder '/'.
There is no file in folder '/store_10000001/DCIM'.
There are 1205 files in folder '/store_10000001/DCIM/114_FUJI'.
#1     DSCF8599.JPG               rd 13639 KB 6240x4160 image/jpeg 1795310272
#2     DSCF8600.JPG               rd 11305 KB 6240x4160 image/jpeg 1795310304
There are 800 files in folder '/store_10000001/DCIM/115_FUJI'.
#1206  DSCF0995.JPG               rd  6978 KB 6240x4160 image/jpeg 1795866328
#1207  DSCF0996.RAF               rd 25000 KB image/x-fuji-raf 1795866330`;

describe('parseList', () => {
	it('parses files per folder, with and without dimensions', () => {
		const list = parseList(sample);
		expect(list).toHaveLength(4);
		expect(list[0]).toEqual({
			id: '/store_10000001/DCIM/114_FUJI/DSCF8599.JPG',
			folder: '/store_10000001/DCIM/114_FUJI',
			index: 1,
			name: 'DSCF8599.JPG',
			size: 13639 * 1024,
			width: 6240,
			height: 4160,
			mime: 'image/jpeg',
			mtime: 1795310272
		});
		// --list-files numbers globally (#1206); --get-file wants the position in the folder.
		expect(list[2]).toMatchObject({ folder: '/store_10000001/DCIM/115_FUJI', index: 1 });
		expect(list[3]).toMatchObject({
			name: 'DSCF0996.RAF',
			width: undefined,
			mime: 'image/x-fuji-raf'
		});
	});
});
