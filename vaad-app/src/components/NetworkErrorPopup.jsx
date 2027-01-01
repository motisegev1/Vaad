import React from 'react';
import { Button, Dialog } from './ui/kit';

const NetworkErrorPopup = ({ isVisible, onClose, message = "זוהה תקלה באפליקציה ויטופל בהקדם המכם הסליחה" }) => {
  if (!isVisible) return null;

  return (
    <Dialog
      title="שגיאת חיבור"
      icon="cloud_off"
      iconTone="error"
      zClass="z-[10000]"
      onClose={onClose}
      footer={<Button className="w-full sm:w-auto sm:min-w-[96px]" onClick={onClose}>הבנתי</Button>}
    >
      <p className="font-body text-body-md text-light-on-surface-variant whitespace-pre-line">{message}</p>
    </Dialog>
  );
};

export default NetworkErrorPopup;
