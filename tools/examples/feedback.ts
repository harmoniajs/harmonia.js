import { command, defineModule } from "harmonia.js/http";

const feedback = command({ name: "feedback", description: "Send feedback", run: () => "Thanks!" });

export default defineModule({ commands: [feedback] });
