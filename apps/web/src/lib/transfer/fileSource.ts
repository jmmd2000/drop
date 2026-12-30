import { createFolderSource, readStream, type FileSource } from "@drop/protocol/client";
import { describeFolderFile, type PickedItem } from "./pickedFiles";

const MAX_TYPE_LENGTH = 255;

export function createSource(item: PickedItem): FileSource {
  if (!(item instanceof File)) {
    const files = item.files.map(picked => ({ ...describeFolderFile(picked), read: () => readStream(picked.file.stream()) }));
    return createFolderSource(item.folderName, files);
  }
  return {
    name: item.name,
    size: item.size,
    type: item.type.slice(0, MAX_TYPE_LENGTH),
    read: () => readStream(item.stream()),
  };
}
