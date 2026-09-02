import { describe, expect, it } from 'vitest';
import { sanitiseUpload, UnsupportedUploadError } from './sanitise';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function pdf(body: string): Uint8Array {
  return encoder.encode(`%PDF-1.7\n${body}\n%%EOF\n`);
}

describe('sanitiseUpload', () => {
  it('leaves a clean PDF byte-identical', () => {
    const bytes = pdf('1 0 obj << /Type /Catalog >> endobj');
    const result = sanitiseUpload(bytes, 'application/pdf', 'fir.pdf');

    expect(result.bytes).toEqual(bytes);
    expect(result.sanitisedFrom).toBeNull();
  });

  it('neutralises PDF JavaScript and launch actions', () => {
    const bytes = pdf('1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj');
    const result = sanitiseUpload(bytes, 'application/pdf', 'hostile.pdf');
    const text = decoder.decode(result.bytes);

    expect(text).not.toContain('/JavaScript');
    expect(text).not.toContain('/OpenAction');
    expect(result.sanitisedFrom).toBe('pdf-active-content');
  });

  it('preserves length exactly, so the cross-reference table stays valid', () => {
    const bytes = pdf('<< /Launch (calc.exe) /AA << >> >>');
    const result = sanitiseUpload(bytes, 'application/pdf', 'hostile.pdf');
    expect(result.bytes.byteLength).toBe(bytes.byteLength);
  });

  it('does not mangle a name that merely starts with a stripped key', () => {
    const bytes = pdf('<< /AAPLColorProfile 1 >>');
    const result = sanitiseUpload(bytes, 'application/pdf', 'colour.pdf');
    expect(decoder.decode(result.bytes)).toContain('/AAPLColorProfile');
  });

  it('records the detected type when it contradicts the declared one', () => {
    const bytes = pdf('1 0 obj << >> endobj');
    const result = sanitiseUpload(bytes, 'image/png', 'not-really.png');
    expect(result.mimeType).toBe('application/pdf');
    expect(result.sanitisedFrom).toBe('image/png');
  });

  it('refuses SVG, which is a script host wearing an image name', () => {
    const svg = encoder.encode('<svg onload="fetch(1)"></svg>');
    expect(() => sanitiseUpload(svg, 'image/svg+xml', 'diagram.svg')).toThrow(
      UnsupportedUploadError,
    );
  });

  it('refuses an empty file', () => {
    expect(() => sanitiseUpload(new Uint8Array(0), 'application/pdf', 'empty.pdf')).toThrow();
  });
});
