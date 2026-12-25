/* Znaki mRX, RX in diamant iz skupne rx-znaki.js (RAXDEV). Brez nje ostane navadno besedilo. */
import React from 'react';

const uide = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
export const Zn: React.FC<{ t: string }> = ({ t }) => {
  const Z = (window as unknown as { RXZnaki?: { html: (s: string) => string } }).RXZnaki;
  return Z ? <span dangerouslySetInnerHTML={{ __html: Z.html(uide(t)) }} /> : <>{t}</>;
};
