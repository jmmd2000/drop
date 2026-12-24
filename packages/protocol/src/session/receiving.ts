import type { OfferedFile } from "../format/peerMessages";
import { meetAsReceiver } from "./meeting";
import type { Transport } from "./transport";

export interface ReceiveOptions {
  transport: Transport;
  code: string;
  /** Shows the offer to the person, and resolves with whether they want it. */
  decide: (files: OfferedFile[]) => Promise<boolean>;
}

/** Meets the sender and answers its offer. Resolves with whether the files were accepted. Always closes the transport. */
export async function receiveFiles({ transport, code, decide }: ReceiveOptions): Promise<boolean> {
  try {
    const channel = await meetAsReceiver(transport, code);
    const { files } = await channel.expect("offer");
    const isAccepted = await decide(files);
    await channel.send({ type: isAccepted ? "accept" : "decline" });
    return isAccepted;
  } finally {
    transport.close();
  }
}
