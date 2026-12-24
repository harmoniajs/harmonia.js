import { Harmonia } from "harmonia.js";
import { createFileStore } from "harmonia.js/stores/file";
import dice from "./modules/dice";

export const app = new Harmonia({
  modules: [dice],
  state: createFileStore({ file: "harmonia.sqlite" }),
});
