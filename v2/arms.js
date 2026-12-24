// The three drivers compared everywhere. All have cameras (or eyes) and ordinary brakes; none has emergency braking.
module.exports={
 people:{humans:1,hear:0,cameras:true,junction:'signals'},
 alone:{hear:0,cameras:true,towers:false,junction:'signals'},      // self-driving, no network
 network:{hear:300,cameras:true,memory:true,junction:'agree'}};    // the same cars with our network
