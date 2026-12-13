/* Раскладка древа в отдельном потоке, чтобы не подвешивать интерфейс. */
self.onmessage = function (event) {
  var data = event.data || {};
  try {
    importScripts('layout.js?v=20261213g');
    var tree = self.TreeLayout.compute({ persons: data.persons }, data.options || {});
    self.postMessage({ id: data.id, tree: tree });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error && error.message ? error.message : error) });
  }
};
