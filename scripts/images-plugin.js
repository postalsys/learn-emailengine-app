/**
 * Remark plugin for the images of the docs. Runs after Docusaurus has turned a Markdown image into an
 * <img> with the pixel size of its file.
 *
 * - An image marked 144 dpi (a screenshot captured at 2x, see scripts/screenshots) gets half of its
 *   pixel size as width and height, so it is shown at the size it had on the screen and stays sharp on
 *   a high-density display. Without this a small dialog would be blown up to the width of the page.
 * - A PNG links to its own file, because a wide screenshot is scaled down to the text column.
 */

const fs = require('fs');
const path = require('path');

const PNG_SIGNATURE = '89504e470d0a1a0a';

// Pixels per meter from the pHYs chunk, which comes before the image data. 0 when there is none
function pixelsPerMeter(file) {
  const head = Buffer.alloc(4096);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.toString('hex', 0, 8) !== PNG_SIGNATURE) {
    return 0;
  }
  for (let pos = 8; pos + 21 < head.length; pos += 12 + head.readUInt32BE(pos)) {
    const type = head.toString('latin1', pos + 4, pos + 8);
    if (type === 'pHYs') {
      return head[pos + 16] === 1 ? head.readUInt32BE(pos + 8) : 0;
    }
    if (type === 'IDAT') {
      return 0;
    }
  }
  return 0;
}

const isRetina = file => Math.round(pixelsPerMeter(file) * 0.0254) === 144;

function processImage(node, parent, index, vfile) {
  const attribute = name => node.attributes.find(entry => entry.name === name);
  const src = attribute('src');
  // require("!url-loader?...!./../../static/img/file.png").default
  const match = src && src.value && typeof src.value.value === 'string' && src.value.value.match(/!([^!"]+\.png)"/);
  if (!match) {
    return;
  }
  const file = path.resolve(path.dirname(vfile.path), match[1]);
  if (isRetina(file)) {
    for (const name of ['width', 'height']) {
      const size = attribute(name);
      if (size) {
        size.value = String(Math.round(Number(size.value) / 2));
      }
    }
  }
  // an image the author already made a link stays as it is
  if (parent.type !== 'link' && parent.name !== 'a') {
    parent.children[index] = {
      type: 'mdxJsxTextElement',
      name: 'a',
      attributes: [
        { type: 'mdxJsxAttribute', name: 'href', value: src.value },
        { type: 'mdxJsxAttribute', name: 'target', value: '_blank' },
        { type: 'mdxJsxAttribute', name: 'className', value: 'image-link' },
        { type: 'mdxJsxAttribute', name: 'title', value: 'Open the full-size image' },
      ],
      children: [node],
    };
  }
}

module.exports = function imagesPlugin() {
  return (tree, vfile) => {
    const walk = node => {
      (node.children || []).forEach((child, index) => {
        if (child.type === 'mdxJsxTextElement' && child.name === 'img') {
          processImage(child, node, index, vfile);
        } else {
          walk(child);
        }
      });
    };
    walk(tree);
  };
};
