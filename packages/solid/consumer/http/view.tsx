import { createHandler, messageCommand } from "harmonia.js/http";
import { Button, File, Message, Text, view } from "@harmonia.js/solid";
import { createSignal } from "solid-js";

declare global {
  namespace Cloudflare {
    interface Env {
      READERS: { add(name: string): void };
    }
  }
}

function Report() {
  const [reader, setReader] = createSignal("nobody");
  return (
    <Message files={[{ name: "report.txt", attachment: new Blob(["Hello!"]) }]}>
      <Text>Last read by {reader()}</Text>
      <File url="attachment://report.txt" />
      <Button
        onClick={({ env, interaction }) => {
          const name = interaction.member?.nick ?? "somebody";
          setReader(name);
          env.READERS.add(name);
        }}
      >
        Read
      </Button>
    </Message>
  );
}

const report = messageCommand({ name: "Report", run: () => view(() => <Report />) });

export default createHandler({ publicKey: "", commands: [report] });
