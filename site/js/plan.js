// Writes the whole map down before there is a map. Its sources and layers used to be added one by one to a running map, which checked and drew everything again after each.
// It takes the calls a MapLibre map takes, and the result is a style the real map starts from. It needs no library, so it is ready by the time the library has arrived.
export function plan(style) {
  const at = id => style.layers.findIndex(l => l.id === id), get = id => style.layers[at(id)], images = [];
  const put = (l, before) => { const i = before ? at(before) : -1; i < 0 ? style.layers.push(l) : style.layers.splice(i, 0, l); };
  return {
    style, images,
    addSource(id, s) { style.sources[id] = s; },
    addLayer(l, before) { if (get(l.id)) throw new Error(`Layer ${l.id} is there already`); put(l, before); },
    addImage(...image) { images.push(image); },
    getLayer: get,
    moveLayer(id, before) { const [l] = style.layers.splice(at(id), 1); put(l, before); },
    setLayoutProperty(id, k, v) { (get(id).layout ??= {})[k] = v; },
    setPaintProperty(id, k, v) { (get(id).paint ??= {})[k] = v; },
    setLayerZoomRange(id, min, max) { Object.assign(get(id), {minzoom: min, maxzoom: max}); },
    /** Layers of a source without data are switched off, so the first frames skip them. */
    hide(source) { for (const l of style.layers) if (l.source === source) (l.layout ??= {}).visibility = 'none'; },
  };
}
