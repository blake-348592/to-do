export { default as moment } from "moment";
export const normalizePath = path => path.replace(/^\/+|\/+$/g, "");
export class MarkdownView {
  constructor(file, value) {
    this.file = file;
    this.editor = {
      getValue: () => value,
      offsetToPos: offset => offset,
      replaceRange: (text, start, end) => { value = value.slice(0, start) + text + value.slice(end); }
    };
  }
  getMode() { return "source"; }
}
