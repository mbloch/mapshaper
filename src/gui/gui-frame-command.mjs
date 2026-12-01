import { quoteCommandValue } from './gui-command-utils';

// A -frame command that creates a frame from a bounding box.
// targetIds  layer target ids (see internal.getLayerTargetId()); the first
//            layer's CRS is the CRS of bbox. With no ids the frame is created
//            on its own, which is how a frame is made in an empty project.
export function getBboxFrameCommand(bbox, width, name, targetIds) {
  var parts = [
    '-frame',
    'bbox=' + quoteCommandValue(bbox.join(',')),
    'width=' + quoteCommandValue(width),
    'name=' + quoteCommandValue(name)
  ];
  if (targetIds && targetIds.length > 0) {
    parts.push('target=' + quoteCommandValue(targetIds.join(',')));
  }
  return parts.join(' ');
}
