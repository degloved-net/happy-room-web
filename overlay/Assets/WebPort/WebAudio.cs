using System.Runtime.InteropServices;
using UnityEngine;

public class WebAudio : MonoBehaviour
{
#if UNITY_WEBGL && !UNITY_EDITOR
	[DllImport("__Internal")] private static extern void SelectMixerBus(string bus);
	[DllImport("__Internal")] private static extern void SetMixerPitch(string bus, float pitch);
	[DllImport("__Internal")] private static extern void SetMixerUnderwater(bool underwater);
#else
	private static void SelectMixerBus(string bus) { }
	private static void SetMixerPitch(string bus, float pitch) { }
	private static void SetMixerUnderwater(bool underwater) { }
#endif

	private string bus;

	private AudioSource[] sources;

	public static void SetPitch(string bus, float pitch) => SetMixerPitch(bus, pitch);

	public static void SetUnderwater(bool underwater) => SetMixerUnderwater(underwater);

	public static void Route(string bus, params AudioSource[] sources)
	{
		WebAudio route = sources[0].gameObject.AddComponent<WebAudio>();
		route.bus = bus;
		route.sources = sources;
	}

	private void LateUpdate()
	{
		SelectMixerBus(bus);
		foreach (AudioSource source in sources)
		{
			if (source != null && source.isPlaying)
			{
				float pitch = source.pitch;
				source.pitch = pitch + 0.001f;
				source.pitch = pitch;
			}
		}
		SelectMixerBus("");
	}
}
