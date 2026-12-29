import {useEffect, useRef, useState} from 'react';
import type {RenderTask} from 'pdfjs-dist';
import {previewReport, type Report} from '../../lib/api/reports';
import {Icon} from '../identity/Icon';

/** Render the stored single-page report without depending on a browser PDF plugin. */
function ReportPreviewPage({id}: {id: string}) {
 const canvas = useRef<HTMLCanvasElement>(null);
 const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

 useEffect(() => {
  const controller = new AbortController();
  let rendering: RenderTask | undefined;

  async function renderPage(target: HTMLCanvasElement): Promise<void> {
   const file = await previewReport(id, controller.signal);
   const [pdfjs, buffer] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    file.arrayBuffer(),
   ]);
   controller.signal.throwIfAborted();

   pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href;
   const loading = pdfjs.getDocument({data: new Uint8Array(buffer), useWasm: false, stopAtErrors: true});
   try {
    const pdf = await loading.promise;
    const page = await pdf.getPage(1);
    controller.signal.throwIfAborted();
    const context = target.getContext('2d');
    if (!context) throw new Error('A 2D canvas is required to render the PDF preview.');

    const viewport = page.getViewport({scale: 2});
    target.width = Math.ceil(viewport.width);
    target.height = Math.ceil(viewport.height);
    rendering = page.render({canvasContext: context, viewport});
    await rendering.promise;
   } finally {
    rendering = undefined;
    await loading.destroy();
   }
  }

  const target = canvas.current!;
  void renderPage(target).then(() => {
   if (!controller.signal.aborted) setStatus('ready');
  }).catch(() => {
   if (!controller.signal.aborted) setStatus('error');
  });
  return () => {
   controller.abort();
   rendering?.cancel();
  };
 }, [id]);

 return <>
  {status === 'loading' && <p role="status">Cargando vista previa…</p>}
  {status === 'error' && <p role="alert" className="notice notice--error">No se pudo cargar la vista previa. Puede consultar el documento con «Descargar PDF».</p>}
  <canvas ref={canvas} className="report-preview__page" hidden={status !== 'ready'} role="img" aria-label="Página del reporte PDF" />
 </>;
}

export function ReportPreview({report, preparing}: {report: Report | null; preparing: boolean}) {
 return <section className="panel report-preview" aria-labelledby="report-preview-title">
  <h2 id="report-preview-title">Vista previa</h2>
  <div className="report-preview__stage">
   {report?.state === 'generado' && report.download_path ? <ReportPreviewPage key={report.id} id={report.id} /> :
    <div className="report-preview__message">
     <Icon name="report" size={28} />
     <p role="status">{preparing ? 'La vista previa se mostrará cuando el PDF esté listo.' : report?.state === 'fallido' ? 'Genere el PDF de nuevo para ver el documento aquí.' : 'Seleccione un período y genere el PDF para verlo aquí.'}</p>
    </div>}
  </div>
 </section>;
}
