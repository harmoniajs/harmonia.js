// An HTTP module: the guides import the counter into Workers.
import { command, defineModule } from "harmonia.js/http";

const count = command({ name: "count", description: "Start a counter", run: () => "0" });

export default defineModule({ commands: [count] });
