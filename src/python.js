// This function is serialized into an isolated worker. It receives only code typed or selected by the student.
export function pythonWorker() {
  const base = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
  let engine;
  let output = '',
    count = 0,
    running = false;
  const write = (text) => {
    if (output.length < 32000) output += (text + '\n').slice(0, 32000 - output.length);
  };
  self.onmessage = async (e) => {
    if (running) return;
    running = true;
    let failed = false,
      initialized = false;
    try {
      if (!engine) {
        importScripts(base + 'pyodide.js');
        engine = await self.loadPyodide({ indexURL: base, stdout: write, stderr: write });
        self.postMessage({ ready: true });
      }
      initialized = true;
      output = '';
      count++;
      const result = await engine.runPythonAsync(e.data);
      if (result !== undefined && result !== null) {
        try {
          write(String(result));
        } finally {
          result?.destroy?.();
        }
      }
    } catch (error) {
      failed = true;
      write(
        initialized
          ? String(error.message || error)
          : 'Python could not load. Check your internet connection and allow cdn.jsdelivr.net. You can also download the notebook for Jupyter.',
      );
    } finally {
      if (output.length >= 32000) output += '\nOutput truncated.';
      self.postMessage({ output, failed, count });
      running = false;
    }
  };
}
export function createKernel() {
  // An opaque-origin frame prevents Python's JavaScript bridge from accessing
  // the GeoFold origin, its storage, and credentials on the model endpoint.
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.hidden = true;
  frame.title = 'Isolated Python session';
  let resolve,
    pending,
    timeout,
    closed = false;
  const started = new Promise((done) => (resolve = done));
  const receive = (event) => {
    if (event.source !== frame.contentWindow || !event.data || closed) return;
    const msg = event.data;
    if (msg.started) resolve();
    if (msg.ready) pending?.status();
    if (typeof msg.output === 'string' && pending) {
      clearTimeout(timeout);
      pending.done({
        output: msg.output.slice(0, 32500),
        failed: !!msg.failed,
        count: Number(msg.count) || 0,
      });
      pending = null;
    }
  };
  window.addEventListener('message', receive);
  const child = `const worker=new Worker(URL.createObjectURL(new Blob([${JSON.stringify('(' + pythonWorker.toString() + ')()')}],{type:'text/javascript'})));
    worker.onmessage=e=>parent.postMessage(e.data,'*');
    worker.onerror=()=>parent.postMessage({failed:true,output:'Python stopped. Restart the kernel or download the notebook.'},'*');
    onmessage=e=>{if(e.source===parent&&typeof e.data==='string')worker.postMessage(e.data)};
    parent.postMessage({started:true},'*');`;
  const cdn = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: ${cdn}; worker-src blob:; connect-src ${cdn}"><script>${child}<\/script>`;
  document.body.append(frame);
  function stop(msg = 'Stopped. Run the cells again to restore variables.') {
    closed = true;
    clearTimeout(timeout);
    window.removeEventListener('message', receive);
    frame.remove();
    pending?.done({ failed: true, output: msg });
    pending = null;
    resolve();
  }
  return {
    get closed() {
      return closed;
    },
    run(code, status) {
      return new Promise((done) => {
        if (pending || closed) return done({ failed: true, output: 'Restart the kernel.' });
        pending = { done, status };
        timeout = setTimeout(
          () =>
            stop(
              'Time limit reached. The kernel has stopped. Check the connection or try a shorter calculation.',
            ),
          90000,
        );
        started.then(() => {
          if (!closed) frame.contentWindow.postMessage(code, '*');
        });
      });
    },
    stop,
  };
}
