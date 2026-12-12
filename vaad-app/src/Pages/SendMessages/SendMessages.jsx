import React, { useState } from 'react';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

function WhatsAppSender() {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');

  const sendMessage = async () => {
    try {
      const response = await fetch(`${API_URL}/api/send-whatsapp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: phoneNumber,
          message: message
        })
      });

      const result = await response.json();
      setStatus(result.success ? 'Message sent!' : 'Failed to send');
    } catch (error) {
      setStatus('Error sending message');
    }
  };

  return (
    <div>
      <input
        type="tel"
        placeholder="Phone number (+1234567890)"
        value={phoneNumber}
        onChange={(e) => setPhoneNumber(e.target.value)}
      />
      <textarea
        placeholder="Your message"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <button onClick={sendMessage}>Send WhatsApp</button>
      {status && <p>{status}</p>}
    </div>
  );
}