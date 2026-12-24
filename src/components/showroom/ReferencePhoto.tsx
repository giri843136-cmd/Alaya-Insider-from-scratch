'use client';
import Image from 'next/image';
import { useRef } from 'react';
import styles from './Photo.module.css';

export default function ReferencePhoto({
  src,
  title,
  portrait = true,
  priority = false,
}: {
  src: string;
  title: string;
  portrait?: boolean;
  priority?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = (
    <Image
      unoptimized
      width={portrait ? 840 : 623}
      height={portrait ? 1260 : 414}
      src={src}
      alt={title}
      loading={priority ? 'eager' : 'lazy'}
    />
  );
  return (
    <>
      <button
        type="button"
        className={styles.photo}
        data-portrait={portrait}
        aria-label={'Enlarge ' + title}
        onClick={() => dialog.current?.showModal()}
      >
        {image}
        <span aria-hidden="true">⤢</span>
      </button>
      <dialog
        className={styles.zoom}
        aria-label={title}
        ref={dialog}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        {image}
        <button type="button" aria-label="Close photo" onClick={() => dialog.current?.close()}>
          ×
        </button>
      </dialog>
    </>
  );
}
