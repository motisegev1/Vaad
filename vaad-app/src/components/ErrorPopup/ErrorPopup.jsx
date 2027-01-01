import React, { useEffect } from 'react';
import { Button, Dialog } from '../ui/kit';

const ErrorPopup = ({ isOpen, onClose, title, message, autoClose = 5000 }) => {
  useEffect(() => {
    if (isOpen && autoClose) {
      const timer = setTimeout(() => {
        onClose();
      }, autoClose);
      
      return () => clearTimeout(timer);
    }
  }, [isOpen, autoClose, onClose]);

  if (!isOpen) return null;

  return (
    <Dialog
      title={title}
      icon="error"
      iconTone="error"
      zClass="z-[10000]"
      onClose={onClose}
      footer={<Button className="w-full sm:w-auto sm:min-w-[96px]" onClick={onClose}>אישור</Button>}
    >
      <p className="font-body text-body-md text-light-on-surface-variant whitespace-pre-line">{message}</p>
    </Dialog>
  );
};

export default ErrorPopup;
