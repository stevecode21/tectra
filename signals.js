// El color acompaña el estado documental. Las alertas requieren verificación.
export const paymentTone=f=>f?.state==='Pagado'?'good':f?.state==='Aprobado'?'warn':''
export const reviewTone=r=>r.issues?.length?'warn':r.reviewed||r.linkedTo?'good':'warn'
export const capacityTone=r=>r.excess>0||r.available===0?'bad':r.available>0?'good':''
