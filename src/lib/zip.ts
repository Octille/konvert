import { zip, type AsyncZippable } from "fflate";

/** Bundles files into one zip, since browsers block several downloads from one click. */
export async function zipFiles(files: { blob: Blob; filename: string }[]): Promise<Blob> {
  const entries: AsyncZippable = {};
  for (const { blob, filename } of files)
    entries[freeName(filename, entries)] = new Uint8Array(await blob.arrayBuffer());

  // Media is already compressed, so just store it
  const data = await new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, { level: 0 }, (error, result) => (error ? reject(error) : resolve(result)))
  );
  return new Blob([new Uint8Array(data)], { type: "application/zip" });
}

/** a.heic and a.png both become a.jpg, so the second is named "a 2.jpg". */
function freeName(filename: string, taken: object): string {
  const dot = filename.lastIndexOf(".");
  let name = filename;
  for (let n = 2; name in taken; n++)
    name = `${filename.slice(0, dot)} ${n}${filename.slice(dot)}`;
  return name;
}
