import api from '../mapshaper.js';
import assert from 'assert';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

// The web UI's export is tested in browser-tests/gui-export-smoke.spec.mjs
describe('PNG and JPEG output', function () {
  var FRAME = '-rectangle bbox=0,0,2,1 name=frame -frame width=200 ' +
    '-style fill="#2166ac" target=frame';

  it('-o out.png writes a PNG at twice the frame size', async function () {
    var out = await api.applyCommands(FRAME + ' -o out.png');
    var png = PNG.sync.read(out['out.png']);
    assert.equal(png.width, 400);
    assert.equal(png.height, 200);
    // the frame's fill, at the center of the image
    var i = (100 * 400 + 200) * 4;
    assert.deepEqual(Array.from(png.data.subarray(i, i + 3)), [0x21, 0x66, 0xac]);
  });

  it('-o out.jpg writes a JPEG at the pixel-ratio= option', async function () {
    var out = await api.applyCommands(FRAME + ' -o out.jpg pixel-ratio=1');
    var img = jpeg.decode(out['out.jpg']);
    assert.equal(img.width, 200);
    assert.equal(img.height, 100);
  });

  ['png', 'jpg', 'jpeg'].forEach(function(fmt) {
    it('format=' + fmt + ' writes a file with the format\'s extension', async function () {
      var out = await api.applyCommands(FRAME + ' -o format=' + fmt);
      assert.deepEqual(Object.keys(out), ['output' + (fmt == 'png' ? '.png' : '.jpg')]);
    });
  });

  describe('native-res', function () {
    var ELEV = '-i test/data/geotiff/sedona-elev.tif'; // 326 x 279 cells

    it('sizes the image to the raster grid, including a grid with non-square cells', async function () {
      // 279 rows halve to 140, so the cells are slightly shorter than they are wide
      var out = await api.applyCommands(ELEV + ' -resample 50% -hillshade -o out.png native-res');
      var png = PNG.sync.read(out['out.png']);
      assert.equal(png.width, 163);
      assert.equal(png.height, 140);
    });

    it('rejects formats other than PNG and JPEG', async function () {
      await assert.rejects(api.applyCommands(ELEV + ' -o out.svg native-res'), /PNG and JPEG/);
      await assert.rejects(api.applyCommands(ELEV + ' -o out.html native-res'), /PNG and JPEG/);
    });

    it('uses the finest grid and respects pixel-ratio=', async function () {
      var out = await api.applyCommands(ELEV + ' -resample 25% + name=coarse ' +
        '-o out.png native-res pixel-ratio=2 target=*');
      var png = PNG.sync.read(out['out.png']);
      assert.equal(png.width, 652);
      assert.equal(png.height, 558);
    });

    it('rejects a fixed output size, a frame, or a map without rasters', async function () {
      await assert.rejects(api.applyCommands(ELEV + ' -o out.png native-res width=100'), /native-res/);
      await assert.rejects(api.applyCommands(ELEV + ' -frame -o out.png native-res'), /native-res/);
      await assert.rejects(api.applyCommands(FRAME + ' -o out.png native-res'), /native-res/);
    });
  });

  it('infers the format from a .png or .jpg filename', function () {
    var infer = api.internal.inferOutputFormat;
    assert.equal(infer('map.png'), 'png');
    assert.equal(infer('map.jpg'), 'jpg');
    assert.equal(infer('map.JPEG'), 'jpg');
  });
});
