importScripts('engine.js', 'ai.js');
onmessage = e => postMessage(Object.assign({ id: e.data.id }, AI.search(e.data.st, e.data.o)));
