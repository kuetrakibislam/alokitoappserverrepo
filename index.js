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