import { Harmonia } from "harmonia.js";
import { createFileStore } from "harmonia.js/stores/file";
import poll from "./poll";

export const app = new Harmonia({
  modules: [poll],
  state: createFileStore({ file: "harmonia.sqlite" }),
});
