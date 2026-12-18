import { describe, expect, it } from 'vitest';
import {
  countSavedFileCategories,
  filterSavedFilesByCategory,
  formatSavedFileSize,
  isAllowedSavedFileMime,
  parseMapsLink,
  parseSavedCoordinate,
  savedFileExtension,
  savedFileTypeLabel,
  savedFileUploadDefaults,
} from './saved-files';

describe('saved files', () => {
  it('normalizes comma decimals only for manual coordinate inputs', () => {
    expect(parseSavedCoordinate(' -16,6869 ')).toBe(-16.6869);
    expect(parseSavedCoordinate('16,68,69')).toBeNull();
    expect(
      parseMapsLink('https://maps.google.com/?q=-16%2C6869%2C-49%2C2648'),
    ).toBeNull();
  });

  it('parses supported Google Maps coordinate formats and rejects invalid ranges', () => {
    expect(
      parseMapsLink('https://maps.google.com/maps/@-23.55,-46.63,15z'),
    ).toEqual({
      latitude: -23.55,
      longitude: -46.63,
    });
    expect(
      parseMapsLink('https://maps.google.com/maps/@-23.5,-46,15z'),
    ).toEqual({
      latitude: -23.5,
      longitude: -46,
    });
    expect(
      parseMapsLink('https://maps.google.com/maps/@-16.6869,-49.2648,17z'),
    ).toEqual({
      latitude: -16.6869,
      longitude: -49.2648,
    });
    for (const suffix of ['?entry=ttu', '/data=viewport', '#map', '']) {
      expect(
        parseMapsLink(
          `https://maps.google.com/maps/@-16.6869,-49.2648${suffix}`,
        ),
      ).toEqual({
        latitude: -16.6869,
        longitude: -49.2648,
      });
    }
    expect(
      parseMapsLink(
        'https://www.google.com/maps/place/Cafe/@-16.6869,-49.2648,17z/data=!3m1!4b1!4m6!3m5!1s0x935ef0a1b2c3d4e5!8m2!3d-16.6791!4d-49.2569!16s%2Fg%2Fexample?entry=ttu',
      ),
    ).toEqual({
      latitude: -16.6791,
      longitude: -49.2569,
    });
    expect(
      parseMapsLink('https://maps.google.com/maps/@-23.55,-46.63,15z?q=-1%2C2'),
    ).toEqual({ latitude: -1, longitude: 2 });
    expect(
      parseMapsLink(
        'https://maps.google.com/maps/@-23.55,-46.63,15z?ll=-1%2C2',
      ),
    ).toEqual({ latitude: -1, longitude: 2 });
    expect(parseMapsLink('https://maps.google.com/?q=-23.55%2C-46.63')).toEqual(
      {
        latitude: -23.55,
        longitude: -46.63,
      },
    );
    expect(
      parseMapsLink('https://maps.google.com/?query=-23.55%2C-46.63'),
    ).toEqual({ latitude: -23.55, longitude: -46.63 });
    expect(parseMapsLink('https://maps.google.com/?q=91%2C-46.63')).toBeNull();
  });

  it('counts and filters categories', () => {
    const files = [
      { category: 'catalog' as const },
      { category: 'spec_sheet' as const },
      { category: 'catalog' as const },
      { category: 'location' as const },
    ];

    expect(countSavedFileCategories(files)).toEqual({
      all: 4,
      catalog: 2,
      spec_sheet: 1,
      video: 0,
      location: 1,
      other: 0,
    });
    expect(filterSavedFilesByCategory(files, 'catalog')).toEqual([
      files[0],
      files[2],
    ]);
  });

  it('formats saved file types and sizes for the table', () => {
    expect(savedFileTypeLabel({ kind: 'file', mime: 'text/plain' })).toBe(
      'Texto',
    );
    expect(isAllowedSavedFileMime('text/plain')).toBe(true);
    expect(savedFileExtension('text/plain')).toBe('txt');
    expect(
      savedFileTypeLabel({
        kind: 'file',
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ).toBe('Planilha');
    expect(savedFileTypeLabel({ kind: 'location', mime: null })).toBe(
      'Localização',
    );
    expect(formatSavedFileSize(4.2 * 1024 * 1024)).toBe('4,2 MB');
    expect(formatSavedFileSize(null)).toBe('—');
  });

  it('defaults upload titles and categories from the file', () => {
    expect(
      savedFileUploadDefaults({
        name: 'catálogo de verão.pdf',
        type: 'application/pdf',
      }),
    ).toEqual({ title: 'catálogo de verão', category: 'catalog' });
    expect(
      savedFileUploadDefaults({ name: 'video.mp4', type: 'video/mp4' }),
    ).toEqual({ title: 'video', category: 'video' });
    expect(
      savedFileUploadDefaults({
        name: `${'x'.repeat(125)}.pdf`,
        type: 'application/pdf',
      }),
    ).toEqual({ title: 'x'.repeat(120), category: 'catalog' });
    expect(
      savedFileUploadDefaults({ name: 'instrucoes.txt', type: 'text/plain' }),
    ).toEqual({ title: 'instrucoes', category: 'other' });
  });
});
