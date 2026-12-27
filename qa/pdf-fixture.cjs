"use strict";
function makePdf() {
  const pages = Array.from({length:413},(_,i)=>(i+3)+" 0 R");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 413 /Kids ["+pages.join(" ")+"] >>"
  ];
  // Different colors make a stale canvas detectable even when the input changes.
  for(let i=1;i<=413;i++) {
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> /Contents "+(416+i%2)+" 0 R >>");
  }
  for(const color of ["1 0 0","0 0 1"]) {
    const stream = color+" rg 0 0 595 842 re f";
    objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");
  }
  let pdf = "%PDF-1.4\n";
  const count = objects.length+1;
  let xref = "xref\n0 "+count+"\n0000000000 65535 f \n";
  objects.forEach((body,i)=>{
    xref+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+body+"\nendobj\n";
  });
  return {name:"ARQUIT~2.PDF",mimeType:"application/pdf",
    buffer:Buffer.from(pdf+xref+"trailer\n<< /Size "+count+" /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF")};
}

module.exports = makePdf;
