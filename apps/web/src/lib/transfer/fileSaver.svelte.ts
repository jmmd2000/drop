/** Some browsers drop all but the last download when several start at the same moment. */
const BETWEEN_SAVES_MS = 150;

export interface SavableFile {
  file: File;
  /** The name that the sender gave it. The browser makes it safe before it uses it. */
  name: string;
}

/** Saves files from the page to the device, and remembers which ones it has saved. */
export class FileSaver {
  /** Each saved file, and the address that the browser reads it from. */
  private saved = $state.raw<{ file: File; address: string }[]>([]);

  isSaved(file: File): boolean {
    return this.saved.some(entry => entry.file === file);
  }

  save({ file, name }: SavableFile): void {
    const earlier = this.saved.find(entry => entry.file === file);
    const address = earlier?.address ?? URL.createObjectURL(file);
    if (!earlier) this.saved = [...this.saved, { file, address }];

    const link = document.createElement("a");
    link.href = address;
    link.download = name;
    link.click();
  }

  /** Saves the ones that aren't saved yet. */
  async saveAll(files: SavableFile[]): Promise<void> {
    for (const savable of files.filter(({ file }) => !this.isSaved(file))) {
      this.save(savable);
      await new Promise(resolve => setTimeout(resolve, BETWEEN_SAVES_MS));
    }
  }

  /** Lets the browser drop files. It reads from their addresses for as long as it's saving, so this is only for when they are finished with. */
  forget(files: SavableFile[]): void {
    for (const { file } of files) {
      const entry = this.saved.find(saved => saved.file === file);
      if (entry) URL.revokeObjectURL(entry.address);
      this.saved = this.saved.filter(saved => saved !== entry);
    }
  }
}
