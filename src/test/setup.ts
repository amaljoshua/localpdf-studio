// Vitest test setup — provide DOMMatrix stub for pdfjs-dist in jsdom
if (typeof globalThis.DOMMatrix === 'undefined') {
  class DOMMatrixStub {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    m11 = 1;
    m12 = 0;
    m21 = 0;
    m22 = 1;
    m41 = 0;
    m42 = 0;
    multiply() {
      return this;
    }
    translate() {
      return this;
    }
    scale() {
      return this;
    }
  }
  (globalThis as unknown as { DOMMatrix: unknown }).DOMMatrix = DOMMatrixStub;
}
