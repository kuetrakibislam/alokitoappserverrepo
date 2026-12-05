import express from 'express';
import { MongoClient, ObjectId } from 'mongodb';
import 'dotenv/config';
import cors from 'cors' 

const app = express();
const port = process.env.PORT || 5000;
const client = new MongoClient(process.env.MONGODB_URI);
app.use(cors());
app.use(express.json());

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const connectedClient = await connectToMongoDB();  
const db = connectedClient.db('AlokitoappDB');
const eventCollection = db.collection('events');
const userCollection = db.collection('users');

// One document per (user, event) pair records a "join". The unique compound
// index makes the join endpoint idempotent, so double-clicking "Join event"
// can never create duplicate rows or inflate the joined count.
const joinedEventCollection = db.collection('joined-events');
await joinedEventCollection.createIndex({ userId: 1, eventId: 1 }, { unique: true });


//http://localhost:5000/create-event
app.post('/create-event', async (req, res) => {
   const data = req.body; // body  থেকে ডেটা রিসিভ করো
   const result = await eventCollection.insertOne(data); // ডেটা ইনসার্ট করো
   res.send({result});
   console.log(result);
})


//http://localhost:5000/upcoming-events  // get api url for all events

app.get('/upcoming-events', async(req, res) => {
  const result = await eventCollection.find().toArray();  // collection থেকে ডেটা টা নিতে হবে (find করলে collection এর সব ডেটা আসবে) 
								// তারপর  array  তে  convert করতে হবে    
  res.send(result);   // server ব্রাউজারে দেখার জন্যে
})

//http://localhost:5000/homepage-upcoming-events // get api url for 6 events
app.get('/homepage-upcoming-events', async(req, res) => {
  const result = await eventCollection.find().limit(6).toArray();  // collection থেকে ডেটা টা নিতে হবে (find করলে collection এর সব ডেটা আসবে) 
								// তারপর  array  তে  convert করতে হবে    
  res.send(result);   // server ব্রাউজারে দেখার জন্যে
})

//http://localhost:5000/upcoming-events/:id  // get api url for id
app.get('/upcoming-events/:id',async(req, res)=> {
  const {id} = req.params;
  const result = await eventCollection.findOne({_id:new ObjectId(id)})
  res.send(result);
})

//http://localhost:5000/upcoming-events/:id  // update an event
app.put('/upcoming-events/:id', async (req, res) => {
  const { id } = req.params;

  if (!ObjectId.isValid(id)) {
    res.status(400).send({ message: 'Invalid event id' });
    return;
  }

  const { title, type, thumbnail, location, description, date } = req.body ?? {};

  const result = await eventCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { title, type, thumbnail, location, description, date } }
  );

  if (result.matchedCount === 0) {
    res.status(404).send({ message: 'Event not found' });
    return;
  }

  res.send({ result });
})

//http://localhost:5000/upcoming-events/:id  // delete an event
app.delete('/upcoming-events/:id', async (req, res) => {
  const { id } = req.params;

  if (!ObjectId.isValid(id)) {
    res.status(400).send({ message: 'Invalid event id' });
    return;
  }

  const result = await eventCollection.deleteOne({ _id: new ObjectId(id) });

  if (result.deletedCount === 0) {
    res.status(404).send({ message: 'Event not found' });
    return;
  }

  res.send({ result });
})

/**
 * GET /joined-events?userId=<id>
 * Returns only the events that the given user joined, sorted by event date
 * (soonest first). The Next.js API route supplies the user id from the
 * authenticated session, so users can never read another user's list.
 */
app.get('/joined-events', async (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';

  if (!userId) {
    res.status(400).send({ message: 'A user id is required' });
    return;
  }

  // Step 1: find every join document that belongs to this user.
  const joins = await joinedEventCollection.find({ userId }).toArray();

  if (joins.length === 0) {
    res.send([]);
    return;
  }

  // Step 2: load the matching events and sort them by date ascending.
  const eventIds = joins.map((join) => join.eventId);
  const events = await eventCollection.find({ _id: { $in: eventIds } }).toArray();

  events.sort((first, second) =>
    String(first.date ?? first.eventDate ?? '').localeCompare(
      String(second.date ?? second.eventDate ?? '')
    )
  );

  res.send(events);
})

/**
 * GET /joined-events/status?userId=<id>&eventId=<id>
 * Tells the event details page whether the current user already joined, so
 * the button can start in the correct state after a page reload.
 */
app.get('/joined-events/status', async (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
  const eventId = typeof req.query.eventId === 'string' ? req.query.eventId.trim() : '';

  if (!userId || !ObjectId.isValid(eventId)) {
    res.status(400).send({ message: 'A valid user id and event id are required' });
    return;
  }

  const join = await joinedEventCollection.findOne({
    userId,
    eventId: new ObjectId(eventId),
  });

  res.send({ joined: Boolean(join) });
})

/**
 * POST /joined-events  { userId, eventId }
 * Records that a user joined an event. If the join already exists the
 * request succeeds without incrementing the joined count again.
 */
app.post('/joined-events', async (req, res) => {
  const { userId, eventId } = req.body ?? {};

  if (typeof userId !== 'string' || !userId.trim()) {
    res.status(400).send({ message: 'A user id is required' });
    return;
  }

  if (typeof eventId !== 'string' || !ObjectId.isValid(eventId)) {
    res.status(400).send({ message: 'A valid event id is required' });
    return;
  }

  const eventObjectId = new ObjectId(eventId);

  // Only events that really exist in the database can be joined.
  const event = await eventCollection.findOne(
    { _id: eventObjectId },
    { projection: { joinedCount: 1 } }
  );

  if (!event) {
    res.status(404).send({ message: 'Event not found' });
    return;
  }

  // Upsert keeps this endpoint idempotent: a repeated click matches the
  // existing join document instead of inserting a second one.
  const result = await joinedEventCollection.updateOne(
    { userId: userId.trim(), eventId: eventObjectId },
    {
      $setOnInsert: {
        userId: userId.trim(),
        eventId: eventObjectId,
        joinedAt: new Date(),
      },
    },
    { upsert: true }
  );

  const alreadyJoined = result.upsertedCount === 0;

  // Keep the public "people joined" counter on the event in sync, but only
  // when this was a brand new join.
  if (!alreadyJoined) {
    await eventCollection.updateOne(
      { _id: eventObjectId },
      { $inc: { joinedCount: 1 } }
    );
  }

  const updatedEvent = await eventCollection.findOne(
    { _id: eventObjectId },
    { projection: { joinedCount: 1 } }
  );

  res.status(alreadyJoined ? 200 : 201).send({
    joined: true,
    alreadyJoined,
    joinedCount: updatedEvent?.joinedCount ?? 0,
  });
})

// app.get('/users', async(req, res) =>{  
// 	const cursor = userCollection.find({});
// 	const allUsers = await cursor.toArray();
// 	res.send('allUsers');
// })



app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})

export default app;