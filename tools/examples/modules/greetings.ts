import { command, defineModule } from "harmonia.js";

const hello = command({ name: "hello", description: "Say hello", run: () => "Hello!" });

export default defineModule({ name: "greetings", commands: [hello] });
