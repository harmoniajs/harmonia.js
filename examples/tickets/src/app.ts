import { Harmonia } from "harmonia.js";
import { createFileStore } from "harmonia.js/stores/file";
import tickets from "./tickets";

export const app = new Harmonia({
  modules: [tickets],
  state: createFileStore({ file: "harmonia.sqlite" }),
});
