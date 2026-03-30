const express = require('express');
const twilio = require('twilio');
const admin = require('firebase-admin');
const app = express();

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

const MY_CELL       = '+16475619500';
const TWILIO_NUMBER = '+16475605292';
const AUTO_TEXT     = "Hi! This is Collingwood Windows. Sorry we missed your call! Reply here and we'll get back to you right away.";

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken  = process.env.TWILIO_AUTH_TOKEN;

// Init Firebase
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

// INCOMING CALL → FORWARD TO YOUR CELL
app.post('/voice', async (req, res) => {
  const from = req.body.From;
  const callSid = req.body.CallSid;
  await db.collection('calls').doc(callSid).set({
    from,
    to: TWILIO_NUMBER,
    status: 'incoming',
    answered: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  const twiml = new twilio.twiml.VoiceResponse();
  const dial = twiml.dial({ timeout: 20, callerId: TWILIO_NUMBER });
  dial.number({
    statusCallbackEvent: 'completed',
    statusCallback: '/missed',
    statusCallbackMethod: 'POST'
  }, MY_CELL);
  res.type('text/xml');
  res.send(twiml.toString());
});

// MISSED CALL → FIRE AUTO-TEXT
app.post('/missed', async (req, res) => {
  const callStatus = req.body.DialCallStatus;
  const callerNumber = req.body.From;
  const callSid = req.body.CallSid;
  console.log('Missed callback status:', callStatus, 'from:', callerNumber);

  const missed = ['no-answer', 'busy', 'failed', 'canceled'];
  const wasAnswered = !missed.includes(callStatus);

  await db.collection('calls').doc(callSid).set({
    status: callStatus,
    answered: wasAnswered,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });

  if (!wasAnswered) {
    const client = twilio(accountSid, authToken);
    try {
      const msg = await client.messages.create({
        body: AUTO_TEXT,
        from: TWILIO_NUMBER,
        to: callerNumber
      });
      console.log('Auto-text sent:', msg.sid);
      await db.collection('messages').add({
        from: TWILIO_NUMBER,
        to: callerNumber,
        body: AUTO_TEXT,
        direction: 'outbound',
        type: 'auto-text',
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    } catch(err) {
      console.error('Auto-text failed:', err.message);
    }
  }
  res.sendStatus(200);
});

// INCOMING SMS → SAVE TO FIRESTORE
app.post('/sms', async (req, res) => {
  const from = req.body.From;
  const body = req.body.Body;
  console.log('SMS from', from, ':', body);
  await db.collection('messages').add({
    from,
    to: TWILIO_NUMBER,
    body,
    direction: 'inbound',
    type: 'sms',
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  res.sendStatus(200);
});

// SEND SMS FROM DASHBOARD
app.post('/send-sms', async (req, res) => {
  const { to, body } = req.body;
  if (!to || !body) return res.status(400).json({ error: 'Missing to or body' });
  try {
    const client = twilio(accountSid, authToken);
    const msg = await client.messages.create({
      body,
      from: TWILIO_NUMBER,
      to
    });
    await db.collection('messages').add({
      from: TWILIO_NUMBER,
      to,
      body,
      direction: 'outbound',
      type: 'manual',
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json({ success: true, sid: msg.sid });
  } catch(err) {
    console.error('Send SMS error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// HEALTH CHECK
app.get('/', (req, res) => {
  res.json({ status: 'RingLocal backend running', number: TWILIO_NUMBER });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('RingLocal backend live on port', PORT));
