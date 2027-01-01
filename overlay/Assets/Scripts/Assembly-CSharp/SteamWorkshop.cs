using UnityEngine;

public class SteamWorkshop : MonoBehaviour
{
	public static SteamWorkshop singleton;

	public bool inLoading => false;

	public int totalRooms => 0;

	public int loadedRooms => 0;

	private void Awake()
	{
		singleton = this;
	}

	public void GetSubscribedItems() { }

	public void SaveToWorkshop(string fileName, string fileData, string workshopTitle, string workshopDescription, string[] tags) { }
}
