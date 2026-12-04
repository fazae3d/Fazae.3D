/** Quantas fotos do produto pronto cada pedido pode ter (cada foto é uma mensagem no WhatsApp e ocupa armazenamento). */
export const MAX_READY_PHOTOS = 6;

/** Uma foto do produto pronto: caminho no armazenamento e endereço temporário para mostrar na tela. */
export type ReadyPhoto = { path: string; url: string };
