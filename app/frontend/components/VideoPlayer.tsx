interface VideoPlayerProps{
    infoHash: string | undefined;
    fileIndex: number | undefined;
}

export default function VideoPlayer({infoHash, fileIndex}: VideoPlayerProps){
    
    const streamURL = `http://localhost:3001/api/stream/${infoHash}/${fileIndex}`;

    return(
        <div className="w-full max-w-4xl">
            <video src={streamURL}
            controls
            className="full-rounded-lg"
            autoPlay
            onError={()=>{alert("Error loading video. Check infoHash or server.")}}
            ></video>
        </div>
    );

}