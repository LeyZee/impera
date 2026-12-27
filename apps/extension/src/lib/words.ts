/** Someone's words on screen: no « ? » nor quote mark alone on its line. Shown only, never what is copied or sent. */
export const unbroken = (text: string): string =>
  text.replace(/ +(?=[?!:;»])/gu, '\u00a0').replace(/« +/gu, '«\u00a0');

export const quote = (text: string): string => `«\u00a0${unbroken(text)}\u00a0»`;
