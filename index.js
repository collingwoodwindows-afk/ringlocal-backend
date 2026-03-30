const express = require('express');
const twilio = require('twilio');
const app = express();

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

const MY_CELL        = '+16475619500';
const TWILIO_NUMBER  = '+16475605292';
const AUTO_TEXT      = "Hi! This is Collingwood Windows. Sorry we missed your call! Reply here and we'll get back to you right away.";

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken  = process.env.TWILIO_AUTH_TOKEN;

app.post('/voice', (req, res) => {
  const twiml = new twilio.twiml.VoiceResponse();
  const dial = twiml.dial({ timeout: 20, callerId: TWILIO_NUMBER });
  dial.number({ statusCallbackEvent: 'completed', statusCallback: '/missed' }, MY_CELL);
  res.type('text/xml');
  res.send(twiml.toString());
});

app.post('/missed', (req, res) => {
  const callStatus = req.body.DialCallStatus;
  const callerNumber = req.body.From;
  if (callStatus === 'no-answer' || callStatus === 'busy' || callStatus === 'failed') {
    const client = twilio(accountSid, authToken);
    client.messages.create({
      body: AUTO_TEXT,
      from: TWILIO_NUMBER,
      to: callerNumber
    }).then(msg => console.log('Auto-text sent:', msg.sid))
      .catch(err => console.error('Auto-text error:', err));
  }
  res.sendStatus(200);
});

app.post('/sms', (req, res) => {
  const from = req.body.From;
  const body = req.body.Body;
  console.log(`SMS from ${from}: ${body}`);
  res.sendStatus(200);
});

app.get('/', (req, res) => {
  res.json({ status: 'RingLocal backend running ✅', number: TWILIO_NUMBER });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`RingLocal backend live on port ${PORT}`));
