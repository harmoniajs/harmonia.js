import { createHandler, messageCommand } from "harmonia.js/http";
import { Button, File, Message, Text, view } from "@harmonia.js/solid";
import { createSignal } from "solid-js";

function Report() {
  const [reader, setReader] = createSignal("nobody");
  return (
    <Message files={[{ name: "report.txt", attachment: new Blob(["Hello!"]) }]}>
      <Text>Last read by {reader()}</Text>
      <File url="attachment://report.txt" />
      <Button onClick={({ interaction }) => setReader(interaction.member?.nick ?? "somebody")}>
        Read
      </Button>
    </Message>
  );
}

const report = messageCommand({ name: "Report", run: () => view(() => <Report />) });

export default createHandler({ publicKey: "", commands: [report] });
