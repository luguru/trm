import http from 'node:http';
export async function makeMockMail(){
 const messages=[];
 const server=http.createServer(async(req,res)=>{let buf='';for await(const chunk of req)buf+=chunk;messages.push(JSON.parse(buf));res.writeHead(200,{'Content-Type':'application/json'}).end('{"id":"mock"}');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {messages,env:{TRM_MAIL_API_KEY:'mock-key',TRM_MAIL_FROM:'Club <club@example.com>',TRM_MAIL_API_URL:`http://127.0.0.1:${server.address().port}/emails`,APP_ORIGIN:'http://localhost:3000'},code:()=>messages.at(-1)?.text?.match(/es: ([^\n]+)/)?.[1],close:()=>new Promise(resolve=>server.close(resolve))};
}
