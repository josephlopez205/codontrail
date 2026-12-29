/* Runs one command-line program compiled to WebAssembly, then is thrown away.
   Files go in and come out of an in-memory file system. Nothing is uploaded. */
self.onmessage = async (event) => {
  const { tool, args, files, outputs } = event.data;
  const post = (type, value) => self.postMessage({ type, ...value });
  try {
    const base = new URL(tool + "/", self.location.href).href, version = self.location.search;
    importScripts(base + tool + ".js" + version);
    const log = (stream) => (line) => post("log", { stream, line: String(line) });
    let exitCode = 0;
    const module = await self.Module({
      locateFile: (path) => base + path + version,
      print: log("out"),
      printErr: log("err"),
      noInitialRun: true,
      thisProgram: tool,
      onExit: (code) => { exitCode = code; },
      setStatus: () => {},
    });
    for (const [path, text] of Object.entries(files)) module.FS.writeFile(path, text);
    post("started", {});
    try {
      const code = await module.callMain(args);
      if (typeof code === "number") exitCode = code;
    } catch (error) {
      if (error && error.name === "ExitStatus") exitCode = error.status;
      else throw error;
    }
    const result = {};
    for (const path of outputs) {
      try { result[path] = module.FS.readFile(path, { encoding: "utf8" }); } catch { result[path] = null; }
    }
    post("done", { exitCode, files: result });
  } catch (error) {
    post("failed", { message: String((error && error.message) || error) });
  }
};
