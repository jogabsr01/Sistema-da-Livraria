/* Camera selection is advisory: device labels and focus capabilities vary by browser. */
globalThis.LivrariaBarcodeCamera = (() => {
  'use strict';
  const stop = stream => stream?.getTracks().forEach(track => track.stop());
  const unsuitable = label => /ultra[ -]?wide|macro|telephoto|tele\b|front|frontal|user|selfie/i.test(label);
  const rear = label => /back|rear|traseir|environment/i.test(label);
  const main = label => /main|primary|principal|\b1x\b/i.test(label);
  function createReader(zxing) {
    const formats=['EAN_13','EAN_8','UPC_A','UPC_E','CODE_128','CODE_39','ITF'].map(name=>zxing.BarcodeFormat[name]).filter(value=>value!==undefined);
    const hints=new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS,formats],[zxing.DecodeHintType.TRY_HARDER,true]]);
    const reader=new zxing.BrowserMultiFormatReader(hints,250);
    reader.timeBetweenDecodingAttempts=250;
    return reader;
  }
  function isExpectedDecodeError(error,zxing) {
    return ['NotFoundException','ChecksumException','FormatException'].some(name =>
      (typeof zxing[name]==='function' && error instanceof zxing[name]) || error?.name===name);
  }
  async function open(mediaDevices, isCurrent = () => true) {
    const attempts = [
      {facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},
      {facingMode:{ideal:'environment'}},
      true,
    ];
    let stream, lastError;
    for (const video of attempts) {
      try { stream = await mediaDevices.getUserMedia({audio:false,video}); break; }
      catch (error) { lastError=error; if (!['OverconstrainedError','ConstraintNotSatisfiedError','TypeError'].includes(error?.name)) throw error; }
    }
    if (!stream) throw lastError;
    if (!isCurrent()) { stop(stream); return null; }
    try {
      const track=stream.getVideoTracks()[0], settings=track?.getSettings?.() || {};
      const devices=await mediaDevices.enumerateDevices?.();
      if (!isCurrent()) { stop(stream); return null; }
      const current=devices?.find(device=>device.kind==='videoinput' && device.deviceId===settings.deviceId);
      const preferred=devices?.find(device=>device.kind==='videoinput' && device.deviceId && rear(device.label) && main(device.label) && !unsuitable(device.label));
      if (current && unsuitable(current.label) && preferred && preferred.deviceId!==current.deviceId) {
        stop(stream); stream=null;
        try { stream=await mediaDevices.getUserMedia({audio:false,video:{deviceId:{exact:preferred.deviceId},width:{ideal:1280},height:{ideal:720}}}); }
        catch { stream=await mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}}); }
      }
    } catch (error) { if (!stream) throw error; }
    if (!isCurrent()) { stop(stream); return null; }
    try {
      const track=stream.getVideoTracks()[0], capabilities=track?.getCapabilities?.();
      if (capabilities?.focusMode?.includes('continuous')) await track.applyConstraints({advanced:[{focusMode:'continuous'}]});
    } catch { /* Unsupported focus is not a camera failure. */ }
    if (!isCurrent()) { stop(stream); return null; }
    return stream;
  }
  return Object.freeze({open,createReader,isExpectedDecodeError});
})();