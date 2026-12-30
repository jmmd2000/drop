/** Everything the server may use from this package. It holds no crypto, because the server never decrypts anything. */
export { newInviteRequestSchema, openInviteRequestSchema, signInRequestSchema, type APIErrorCode, type InviteState, type InviteSummary, type NewInviteRequest, type WhoAmI } from "./format/api";
export { HIGHEST_ROOM, makeRoomNumber } from "./format/code";
export { MAX_FRAME_BYTES } from "./format/frames";
export {
  clientMessageSchema,
  clientVersionSchema,
  PROTOCOL_VERSION,
  serverMessageSchema,
  type ClientMessage,
  type ServerErrorCode,
  type ServerMessage,
  type TransferRole,
} from "./format/serverMessages";
